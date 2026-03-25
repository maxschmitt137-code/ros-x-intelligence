import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  candidatesTable,
  outcomesTable,
  candidateEventsTable,
  opportunitiesTable,
  ghostingSignalsTable,
  scoringEventsTable,
} from "@workspace/db/schema";
import {
  CreateCandidateBody,
  UpdateCandidateBody,
  LogOutcomeBody,
  ListCandidatesQueryParams,
} from "@workspace/api-zod";
import { eq, desc, sql } from "drizzle-orm";
import { autoLearnFromOutcome } from "./knowledge.js";
import {
  predictPhase,
  computeDriftScore,
  computeFrictionScore,
  computeResponseProbability,
  computeBehavioralRankScore,
  FEED_RANKING_FORMULA,
} from "../lib/behavioral-engine.js";
import {
  detectGhostingSignals,
  calculateGhostingRisk,
  getInterventionRecommendation,
  getSignalLabel,
  getSignalDescription,
  type CandidateActivityHistory,
} from "../lib/ghosting-risk-engine.js";
import {
  scoreCandidateLayers,
  WEIGHT_CONFIG_VERSION,
  type CompanySignals,
} from "../lib/placement-energy-v2.js";
import {
  hurstExponent,
  permutationEntropy,
  recruitingRegime,
  hurstLabel,
  complexityLabel,
  generateInterpretation,
} from "../lib/signal-intelligence.js";
import { buildCandidateTimeSeries, totalDataPoints, computeVolatility } from "../lib/candidate-time-series.js";

const VALID_FEED_STATUSES = ["staged", "active", "parked", "rejected"] as const;
type FeedStatusValue = typeof VALID_FEED_STATUSES[number];

const router: IRouter = Router();

function computeOutreachPriority(alpha: number, sw: number, contact: number): number {
  return Math.min((alpha * 0.45) + (sw * 0.35) + (contact * 0.20), 1.0);
}

function computePlacementEnergy(alpha: number, sw: number, contact: number, state: string): number {
  const stateMultiplier = state === "URGENT" ? 1.0 : state === "SWITCHING" ? 0.85 : state === "OPENING" ? 0.6 : 0.3;
  const identityGap = Math.max(0, alpha - (alpha * 0.7));
  const timing = stateMultiplier;
  return Math.min(Math.round((identityGap + sw * 0.5 + contact * 0.3) * timing * 100), 100);
}

async function runAndLogLayeredScoring(
  candidate: typeof candidatesTable.$inferSelect,
  roleId?: number,
  companySignals?: CompanySignals
): Promise<{ replyProb: number; interestProb: number; placementProb: number; peScore: number }> {
  const scored = scoreCandidateLayers({ candidate, role: roleId ? { id: roleId } : undefined, companySignals });

  await db.insert(scoringEventsTable).values({
    candidateId: candidate.id,
    roleId: roleId ?? null,
    replyProb: scored.replyProb,
    interestProb: scored.interestProb,
    placementProb: scored.placementProb,
    peScore: scored.peScore,
    signalsSnapshot: scored.signalsSnapshot as Record<string, unknown>,
    weightConfigVersion: WEIGHT_CONFIG_VERSION,
  });

  return {
    replyProb: scored.replyProb,
    interestProb: scored.interestProb,
    placementProb: scored.placementProb,
    peScore: scored.peScore,
  };
}

async function logEvent(
  candidateId: number,
  eventType: typeof candidateEventsTable.$inferInsert["eventType"],
  opts?: {
    fromStatus?: string;
    toStatus?: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  }
) {
  await db.insert(candidateEventsTable).values({
    candidateId,
    eventType,
    fromStatus: opts?.fromStatus ?? null,
    toStatus: opts?.toStatus ?? null,
    reason: opts?.reason ?? null,
    metadata: opts?.metadata ?? null,
  });
}

function deriveGithubSignals(c: typeof candidatesTable.$inferSelect) {
  const hasGithub = (c.profileUrl ?? "").includes("github.com") || c.importedFromBucket === "repo_discovery";

  if (c.githubBuildSignal != null) {
    return {
      githubBuildSignal: c.githubBuildSignal,
      githubReasoningSignal: c.githubReasoningSignal ?? 0,
      githubTasteSignal: c.githubTasteSignal ?? 0,
      githubMomentumSignal: c.githubMomentumSignal ?? 0,
      githubSwitchSignal: c.githubSwitchSignal ?? 0,
    };
  }

  if (!hasGithub) {
    return {
      githubBuildSignal: null,
      githubReasoningSignal: null,
      githubTasteSignal: null,
      githubMomentumSignal: null,
      githubSwitchSignal: null,
    };
  }

  const alpha = c.alphaScore ?? 0;
  const forkRatio = c.forkRatio ?? 0.3;
  const repoLangs = (c.repoLanguages ?? []).length;

  return {
    githubBuildSignal: Math.min(alpha * 0.8 + Math.min(repoLangs / 10, 0.2), 1.0),
    githubReasoningSignal: Math.min(alpha * 0.6 + (c.positiveSignals ?? []).length * 0.05, 1.0),
    githubTasteSignal: Math.min(forkRatio * 0.5 + alpha * 0.3, 1.0),
    githubMomentumSignal: Math.min((c.switchProbability ?? 0) * 0.7 + alpha * 0.3, 1.0),
    githubSwitchSignal: Math.min((c.switchProbability ?? 0) * 0.9 + (c.state === "SWITCHING" || c.state === "URGENT" ? 0.2 : 0), 1.0),
  };
}

function derive4AxisScores(c: typeof candidatesTable.$inferSelect) {
  const qualificationScore = c.qualificationScore ?? Math.round(c.alphaScore * 100);
  const activationScore = c.activationScore ?? Math.round(
    (c.state === "URGENT" ? 1.0 : c.state === "SWITCHING" ? 0.85 : c.state === "OPENING" ? 0.55 : 0.25) * 100
  );
  const reachabilityScore = c.reachabilityScore ?? Math.round(c.contactability * 100);
  const expectedValueScore = c.expectedValueScore ?? Math.round(
    Math.min((c.alphaScore * 0.4 + c.switchProbability * 0.4 + c.contactability * 0.2) * 100, 100)
  );
  return { qualificationScore, activationScore, reachabilityScore, expectedValueScore };
}

function candidateToResponse(c: typeof candidatesTable.$inferSelect, lastOutcomeType?: string | null, outcomesCount?: number) {
  const ghSignals = deriveGithubSignals(c);
  const axisScores = derive4AxisScores(c);

  return {
    id: c.id,
    username: c.username,
    fullName: c.fullName ?? null,
    location: c.location ?? null,
    profileUrl: c.profileUrl ?? null,
    avatarUrl: c.avatarUrl ?? null,
    role: c.role ?? null,
    stack: c.stack ?? [],
    candidateType: c.candidateType,
    state: c.state,
    alphaScore: c.alphaScore,
    switchProbability: c.switchProbability,
    contactability: c.contactability,
    outreachPriority: c.outreachPriority,
    placementEnergy: c.placementEnergy,
    qualificationScore: axisScores.qualificationScore,
    activationScore: axisScores.activationScore,
    reachabilityScore: axisScores.reachabilityScore,
    expectedValueScore: axisScores.expectedValueScore,
    priorityScore: c.priorityScore ?? null,
    evidenceCount: c.evidenceCount ?? null,
    confidenceLevel: c.confidenceLevel ?? null,
    redFlagCount: c.redFlagCount ?? null,
    redFlags: c.redFlags ?? null,
    positiveSignals: c.positiveSignals ?? null,
    forkRatio: c.forkRatio ?? null,
    repoLanguages: c.repoLanguages ?? null,
    githubBuildSignal: ghSignals.githubBuildSignal,
    githubReasoningSignal: ghSignals.githubReasoningSignal,
    githubTasteSignal: ghSignals.githubTasteSignal,
    githubMomentumSignal: ghSignals.githubMomentumSignal,
    githubSwitchSignal: ghSignals.githubSwitchSignal,
    feedStatus: c.feedStatus,
    importedFromBucket: c.importedFromBucket ?? null,
    importedFromQuery: c.importedFromQuery ?? null,
    importedWithRoleTemplateId: c.importedWithRoleTemplateId ?? null,
    templateScoreDelta: c.templateScoreDelta ?? null,
    templateScoreReasons: c.templateScoreReasons ?? null,
    hookType: c.hookType ?? null,
    bestChannel: c.bestChannel ?? null,
    switchReason: c.switchReason ?? null,
    notes: c.notes ?? null,
    lastOutreach: c.lastOutreach ? c.lastOutreach.toISOString() : null,
    windowDecay: c.windowDecay ?? null,
    phase: c.phase ?? null,
    behavioralDriftScore: c.behavioralDriftScore ?? null,
    frictionScore: c.frictionScore ?? null,
    frictionLabel: c.frictionLabel ?? null,
    responseProbability: c.responseProbability ?? null,
    clusterIds: c.clusterIds ?? null,
    ghostingRiskScore: c.ghostingRiskScore ?? null,
    ghostingRiskCalculatedAt: c.ghostingRiskCalculatedAt ? c.ghostingRiskCalculatedAt.toISOString() : null,
    replyProb: c.replyProb ?? null,
    interestProb: c.interestProb ?? null,
    placementProb: c.placementProb ?? null,
    importedFrom: c.importedFrom ?? null,
    sourceReputation: c.sourceReputation ?? null,
    sourceTags: c.sourceTags ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    lastOutcomeType: lastOutcomeType ?? null,
    outcomesCount: outcomesCount ?? 0,
  };
}

async function runGhostingRiskForCandidate(candidateId: number): Promise<void> {
  try {
    const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, candidateId));
    if (!candidate) return;

    if (!["active"].includes(candidate.feedStatus)) return;

    const outcomes = await db.select().from(outcomesTable).where(eq(outcomesTable.candidateId, candidateId)).orderBy(desc(outcomesTable.createdAt));
    const events = await db.select().from(candidateEventsTable).where(eq(candidateEventsTable.candidateId, candidateId)).orderBy(desc(candidateEventsTable.createdAt));

    const history: CandidateActivityHistory = {
      candidate: {
        createdAt: candidate.createdAt,
        state: candidate.state,
        switchReason: candidate.switchReason,
        notes: candidate.notes,
      },
      outcomes: outcomes.map((o) => ({
        outcomeType: o.outcomeType,
        notes: o.notes,
        createdAt: o.createdAt,
      })),
      events: events.map((e) => ({
        eventType: e.eventType,
        metadata: e.metadata as Record<string, unknown> | null,
        createdAt: e.createdAt,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
      })),
      messages: [],
    };

    const signals = detectGhostingSignals(history);
    const risk = calculateGhostingRisk(signals);

    await db.update(candidatesTable)
      .set({ ghostingRiskScore: risk.score, ghostingRiskCalculatedAt: new Date() })
      .where(eq(candidatesTable.id, candidateId));

    if (signals.length > 0) {
      await db.delete(ghostingSignalsTable).where(eq(ghostingSignalsTable.candidateId, candidateId));
      await db.insert(ghostingSignalsTable).values(
        signals.map((s) => ({
          candidateId,
          signalType: s.signalType,
          signalValue: s.signalValue,
          context: s.context,
        }))
      );
    }
  } catch {
    // Non-critical — do not propagate
  }
}

function computeBehavioralFields(
  candidate: typeof candidatesTable.$inferInsert & { createdAt?: Date; updatedAt?: Date },
  outcomes: Array<{ outcomeType: string; createdAt: Date; hookUsed?: string | null; channel?: string | null }>
) {
  const signals = {
    candidateType: candidate.candidateType as string,
    state: candidate.state as string,
    switchProbability: candidate.switchProbability ?? 0,
    alphaScore: candidate.alphaScore ?? 0,
    contactability: candidate.contactability ?? 0,
    role: candidate.role ?? null,
    stack: candidate.stack ?? [],
    switchReason: candidate.switchReason ?? null,
    repoLanguages: (candidate.repoLanguages as string[] | null | undefined) ?? null,
    positiveSignals: (candidate.positiveSignals as string[] | null | undefined) ?? null,
    redFlagCount: (candidate.redFlagCount as number | null | undefined) ?? null,
    location: candidate.location ?? null,
    qualificationScore: (candidate.qualificationScore as number | null | undefined) ?? null,
    evidenceCount: (candidate.evidenceCount as number | null | undefined) ?? null,
    createdAt: candidate.createdAt ?? new Date(),
    updatedAt: candidate.updatedAt ?? new Date(),
  };

  const phase = predictPhase(signals);
  const behavioralDriftScore = computeDriftScore(signals);
  const { score: frictionScore, label: frictionLabel } = computeFrictionScore(signals);
  const responseProbability = computeResponseProbability(signals, phase, outcomes);

  return { phase, behavioralDriftScore, frictionScore, frictionLabel, responseProbability };
}

router.get("/", async (req, res) => {
  const query = ListCandidatesQueryParams.safeParse(req.query);
  const tabFilter = query.success ? query.data.tab : undefined;
  const stateFilter = query.success ? query.data.state : undefined;

  let feedStatusFilter: string[] | undefined;
  if (tabFilter === "feed") {
    feedStatusFilter = ["active"];
  } else if (tabFilter === "pipeline") {
    feedStatusFilter = ["active", "parked"];
  } else if (tabFilter === "inbox") {
    feedStatusFilter = ["staged"];
  }

  let candidates = await db.select().from(candidatesTable).orderBy(
    sql`${candidatesTable.priorityScore} DESC NULLS LAST`,
    desc(candidatesTable.outreachPriority)
  );

  if (feedStatusFilter) {
    candidates = candidates.filter((c) => feedStatusFilter!.includes(c.feedStatus));
  }
  if (stateFilter) {
    candidates = candidates.filter((c) => c.state === stateFilter);
  }

  const allOutcomes = await db.select().from(outcomesTable).orderBy(desc(outcomesTable.createdAt));
  const outcomeByCandidateId = new Map<number, typeof outcomesTable.$inferSelect[]>();
  for (const o of allOutcomes) {
    const arr = outcomeByCandidateId.get(o.candidateId) ?? [];
    arr.push(o);
    outcomeByCandidateId.set(o.candidateId, arr);
  }

  const candidateResponses = candidates.map((c) => {
    const outcomes = outcomeByCandidateId.get(c.id) ?? [];
    return candidateToResponse(c, outcomes[0]?.outcomeType ?? null, outcomes.length);
  });

  candidateResponses.sort((a, b) => {
    const phaseOrder: Record<string, number> = {
      Switching: 5, Exploration: 4, Curiosity: 3, Friction: 2, Stable: 1,
    };
    const aPhase = phaseOrder[a.phase ?? "Stable"] ?? 1;
    const bPhase = phaseOrder[b.phase ?? "Stable"] ?? 1;
    const aDrift = a.behavioralDriftScore ?? 0;
    const bDrift = b.behavioralDriftScore ?? 0;
    const aFrictionInv = 1 - ((a.frictionScore ?? 50) / 100);
    const bFrictionInv = 1 - ((b.frictionScore ?? 50) / 100);
    const aResp = a.responseProbability ?? 0.3;
    const bResp = b.responseProbability ?? 0.3;
    const aBase = (a.priorityScore ?? 0) * 100 || a.outreachPriority * 100;
    const bBase = (b.priorityScore ?? 0) * 100 || b.outreachPriority * 100;

    const aScore = aBase * 0.5 + (aPhase * 7 + aDrift * 0.2 + aFrictionInv * 20 + aResp * 25) * 0.5;
    const bScore = bBase * 0.5 + (bPhase * 7 + bDrift * 0.2 + bFrictionInv * 20 + bResp * 25) * 0.5;
    return bScore - aScore;
  });

  res.json(candidateResponses);
});

router.post("/", async (req, res) => {
  const parsed = CreateCandidateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const data = parsed.data;
  const outreachPriority = computeOutreachPriority(data.alphaScore, data.switchProbability, data.contactability);
  const placementEnergy = computePlacementEnergy(data.alphaScore, data.switchProbability, data.contactability, data.state);

  const behavioralFields = computeBehavioralFields({ ...data, outreachPriority, placementEnergy }, []);

  const [created] = await db.insert(candidatesTable).values({
    username: data.username,
    fullName: data.fullName ?? null,
    location: data.location ?? null,
    profileUrl: data.profileUrl ?? null,
    avatarUrl: data.avatarUrl ?? null,
    role: data.role ?? null,
    stack: data.stack ?? [],
    candidateType: data.candidateType,
    state: data.state,
    alphaScore: data.alphaScore,
    switchProbability: data.switchProbability,
    contactability: data.contactability,
    outreachPriority,
    placementEnergy,
    hookType: data.hookType ?? null,
    bestChannel: data.bestChannel ?? null,
    switchReason: data.switchReason ?? null,
    notes: data.notes ?? null,
    phase: behavioralFields.phase,
    behavioralDriftScore: behavioralFields.behavioralDriftScore,
    frictionScore: behavioralFields.frictionScore,
    frictionLabel: behavioralFields.frictionLabel,
    responseProbability: behavioralFields.responseProbability,
  }).returning();

  await logEvent(created!.id, "imported", {
    toStatus: created!.feedStatus,
    metadata: { role: created!.role, candidateType: created!.candidateType },
  });

  setImmediate(async () => {
    try {
      const layered = await runAndLogLayeredScoring(created!);
      await db.update(candidatesTable).set({
        replyProb: layered.replyProb,
        interestProb: layered.interestProb,
        placementProb: layered.placementProb,
        placementEnergy: layered.peScore,
        updatedAt: new Date(),
      }).where(eq(candidatesTable.id, created!.id));
    } catch (_) {}
  });

  res.status(201).json(candidateToResponse(created!, null, 0));
});

router.get("/:id", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const outcomes = await db.select().from(outcomesTable).where(eq(outcomesTable.candidateId, id)).orderBy(desc(outcomesTable.createdAt));
  res.json(candidateToResponse(candidate, outcomes[0]?.outcomeType ?? null, outcomes.length));
});

router.patch("/:id", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const parsed = UpdateCandidateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const data = parsed.data;
  const updates: Partial<typeof candidatesTable.$inferInsert> & { updatedAt: Date } = { updatedAt: new Date() };

  if (data.state !== undefined) updates.state = data.state;
  if (data.notes !== undefined) updates.notes = data.notes ?? null;
  if (data.hookType !== undefined) updates.hookType = data.hookType ?? null;
  if (data.switchReason !== undefined) updates.switchReason = data.switchReason ?? null;
  if (data.lastOutreach !== undefined) updates.lastOutreach = data.lastOutreach ? new Date(data.lastOutreach) : null;

  if (data.alphaScore !== undefined) updates.alphaScore = data.alphaScore;
  if (data.switchProbability !== undefined) updates.switchProbability = data.switchProbability;
  if (data.contactability !== undefined) updates.contactability = data.contactability;

  const [existing] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const alpha = updates.alphaScore ?? existing.alphaScore;
  const sw = updates.switchProbability ?? existing.switchProbability;
  const contact = updates.contactability ?? existing.contactability;
  const state = updates.state ?? existing.state;

  updates.outreachPriority = computeOutreachPriority(alpha, sw, contact);
  updates.placementEnergy = computePlacementEnergy(alpha, sw, contact, state);

  const mergedForBehavior = { ...existing, ...updates };
  const existingOutcomes = await db.select().from(outcomesTable).where(eq(outcomesTable.candidateId, id)).orderBy(desc(outcomesTable.createdAt));
  const behavioralFields = computeBehavioralFields(mergedForBehavior as typeof candidatesTable.$inferInsert & { createdAt?: Date; updatedAt?: Date }, existingOutcomes);
  updates.phase = behavioralFields.phase;
  updates.behavioralDriftScore = behavioralFields.behavioralDriftScore;
  updates.frictionScore = behavioralFields.frictionScore;
  updates.frictionLabel = behavioralFields.frictionLabel;
  updates.responseProbability = behavioralFields.responseProbability;

  const [updated] = await db.update(candidatesTable).set(updates).where(eq(candidatesTable.id, id)).returning();

  if (data.state !== undefined && data.state !== existing.state) {
    await logEvent(id, "state_changed", {
      fromStatus: existing.state,
      toStatus: data.state,
    });
  }

  if (data.notes !== undefined && data.notes !== existing.notes) {
    await logEvent(id, "note_updated");
  }

  res.json(candidateToResponse(updated!, existingOutcomes[0]?.outcomeType ?? null, existingOutcomes.length));
});

router.patch("/:id/status", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const { feedStatus, reason } = req.body as { feedStatus?: unknown; reason?: string };
  if (!feedStatus || !VALID_FEED_STATUSES.includes(feedStatus as FeedStatusValue)) {
    res.status(400).json({ error: `feedStatus must be one of: ${VALID_FEED_STATUSES.join(", ")}` });
    return;
  }

  const [existing] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const [updated] = await db
    .update(candidatesTable)
    .set({ feedStatus: feedStatus as FeedStatusValue, updatedAt: new Date() })
    .where(eq(candidatesTable.id, id))
    .returning();

  const eventTypeMap: Record<FeedStatusValue, typeof candidateEventsTable.$inferInsert["eventType"]> = {
    active: "promoted",
    parked: "parked",
    rejected: "rejected",
    staged: "promoted",
  };
  await logEvent(id, eventTypeMap[feedStatus as FeedStatusValue], {
    fromStatus: existing.feedStatus,
    toStatus: feedStatus as string,
    reason: reason ?? undefined,
  });

  const outcomes = await db.select().from(outcomesTable).where(eq(outcomesTable.candidateId, id)).orderBy(desc(outcomesTable.createdAt));
  res.json(candidateToResponse(updated!, outcomes[0]?.outcomeType ?? null, outcomes.length));
});

router.delete("/:id", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  await db.delete(candidatesTable).where(eq(candidatesTable.id, id));
  res.status(204).send();
});

router.post("/:id/rescore", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const layered = await runAndLogLayeredScoring(candidate);

  const [updated] = await db.update(candidatesTable).set({
    replyProb: layered.replyProb,
    interestProb: layered.interestProb,
    placementProb: layered.placementProb,
    placementEnergy: layered.peScore,
    updatedAt: new Date(),
  }).where(eq(candidatesTable.id, id)).returning();

  const outcomes = await db.select().from(outcomesTable).where(eq(outcomesTable.candidateId, id)).orderBy(desc(outcomesTable.createdAt));
  res.json({
    ...candidateToResponse(updated!, outcomes[0]?.outcomeType ?? null, outcomes.length),
    rescored: true,
    replyProb: layered.replyProb,
    interestProb: layered.interestProb,
    placementProb: layered.placementProb,
    peScore: layered.peScore,
  });
});

router.post("/:id/outcomes", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const parsed = LogOutcomeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const data = parsed.data;
  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const inferredDecisionSource: "system_default" | "template_override" =
    data.roleTemplateId ? "template_override"
    : (candidate.importedWithRoleTemplateId ? "template_override" : "system_default");
  const decisionSource = (data.decisionSource as "system_default" | "template_override" | "operator_override" | null | undefined) ?? inferredDecisionSource;

  const resolvedRoleTemplateId = data.roleTemplateId ?? candidate.importedWithRoleTemplateId ?? null;

  const [outcome] = await db.insert(outcomesTable).values({
    candidateId: id,
    outcomeType: data.outcomeType,
    channel: data.channel ?? null,
    hookUsed: data.hookUsed ?? null,
    notes: data.notes ?? null,
    querySource: data.querySource ?? null,
    roleTemplateId: resolvedRoleTemplateId,
    decisionSource,
    templateScoreDelta: candidate.templateScoreDelta ?? null,
  }).returning();

  await logEvent(id, "outcome_logged", {
    metadata: {
      outcomeType: data.outcomeType,
      channel: data.channel,
      hookUsed: data.hookUsed,
    },
  });

  if (data.outcomeType === "placed") {
    await db.update(candidatesTable).set({ state: "STABLE", updatedAt: new Date() }).where(eq(candidatesTable.id, id));
    await logEvent(id, "state_changed", { fromStatus: candidate.state, toStatus: "STABLE" });
  } else if (data.outcomeType === "interested" || data.outcomeType === "booked" || data.outcomeType === "call_booked" || data.outcomeType === "replied") {
    await db.update(candidatesTable).set({ state: "SWITCHING", updatedAt: new Date() }).where(eq(candidatesTable.id, id));
    await logEvent(id, "state_changed", { fromStatus: candidate.state, toStatus: "SWITCHING" });
  }

  setImmediate(() => { void runGhostingRiskForCandidate(id); });

  autoLearnFromOutcome({
    candidateId: id,
    outcomeType: data.outcomeType,
    channel: data.channel ?? null,
    hookUsed: data.hookUsed ?? null,
    candidatePhase: candidate.state ?? undefined,
    sourceTier: data.outcomeType === "placed" ? "tier_1" : "tier_2",
  }).catch(() => {});

  res.status(201).json({
    id: outcome!.id,
    candidateId: outcome!.candidateId,
    outcomeType: outcome!.outcomeType,
    channel: outcome!.channel ?? null,
    hookUsed: outcome!.hookUsed ?? null,
    notes: outcome!.notes ?? null,
    querySource: outcome!.querySource ?? null,
    roleTemplateId: outcome!.roleTemplateId ?? null,
    decisionSource: outcome!.decisionSource ?? null,
    templateScoreDelta: outcome!.templateScoreDelta ?? null,
    createdAt: outcome!.createdAt.toISOString(),
  });
});

router.get("/:id/opportunities", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [candidate] = await db.select({ id: candidatesTable.id }).from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const opportunities = await db
    .select()
    .from(opportunitiesTable)
    .where(eq(opportunitiesTable.candidateId, id))
    .orderBy(desc(opportunitiesTable.opportunityScore));

  res.json(opportunities.map(o => ({
    id: o.id,
    candidateId: o.candidateId,
    jobId: o.jobId ?? null,
    company: o.company ?? null,
    hookType: o.hookType ?? null,
    channel: o.channel ?? null,
    matchFitScore: o.matchFitScore,
    timingReadinessScore: o.timingReadinessScore,
    closeProbabilityScore: o.closeProbabilityScore,
    companyQualityScore: o.companyQualityScore,
    reachabilityScore: o.reachabilityScore,
    strategicValueScore: o.strategicValueScore,
    opportunityScore: o.opportunityScore,
    estimatedFee: o.estimatedFee,
    expectedValue: o.expectedValue,
    confidenceLevel: o.confidenceLevel,
    evidenceCount: o.evidenceCount,
    missingSignals: o.missingSignals,
    whyNow: o.whyNow,
    counterEvidence: o.counterEvidence,
    decisionSentence: o.decisionSentence ?? null,
    recommendedAction: o.recommendedAction ?? null,
    hookUsed: o.hookUsed ?? null,
    channelUsed: o.channelUsed ?? null,
    outcome: o.outcome ?? null,
    actedAt: o.actedAt ? o.actedAt.toISOString() : null,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  })));
});

router.get("/:id/outcomes", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [candidate] = await db.select({ id: candidatesTable.id }).from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const outcomes = await db
    .select()
    .from(outcomesTable)
    .where(eq(outcomesTable.candidateId, id))
    .orderBy(desc(outcomesTable.createdAt));

  res.json(outcomes.map(o => ({
    id: o.id,
    candidateId: o.candidateId,
    outcomeType: o.outcomeType,
    channel: o.channel ?? null,
    hookUsed: o.hookUsed ?? null,
    notes: o.notes ?? null,
    querySource: o.querySource ?? null,
    roleTemplateId: o.roleTemplateId ?? null,
    decisionSource: o.decisionSource ?? null,
    templateScoreDelta: o.templateScoreDelta ?? null,
    createdAt: o.createdAt.toISOString(),
  })));
});

router.get("/:id/ghosting-signals", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const signals = await db
    .select()
    .from(ghostingSignalsTable)
    .where(eq(ghostingSignalsTable.candidateId, id))
    .orderBy(desc(ghostingSignalsTable.detectedAt));

  const enriched = signals.map((s) => ({
    id: s.id,
    candidateId: s.candidateId,
    signalType: s.signalType,
    signalValue: s.signalValue,
    context: s.context ?? {},
    label: getSignalLabel(s.signalType as Parameters<typeof getSignalLabel>[0]),
    description: getSignalDescription({
      signalType: s.signalType as Parameters<typeof getSignalDescription>[0]["signalType"],
      signalValue: s.signalValue,
      context: (s.context ?? {}) as Record<string, unknown>,
    }),
    intervention: getInterventionRecommendation(s.signalType as Parameters<typeof getInterventionRecommendation>[0]),
    detectedAt: s.detectedAt.toISOString(),
  }));

  res.json({
    ghostingRiskScore: candidate.ghostingRiskScore ?? null,
    ghostingRiskCalculatedAt: candidate.ghostingRiskCalculatedAt ? candidate.ghostingRiskCalculatedAt.toISOString() : null,
    riskLevel:
      (candidate.ghostingRiskScore ?? 0) >= 70 ? "HIGH" :
      (candidate.ghostingRiskScore ?? 0) >= 40 ? "ELEVATED" : "LOW",
    signals: enriched,
  });
});

router.post("/:id/refresh-ghosting-risk", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  await runGhostingRiskForCandidate(id);
  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }
  res.json({
    ghostingRiskScore: candidate.ghostingRiskScore ?? null,
    ghostingRiskCalculatedAt: candidate.ghostingRiskCalculatedAt ? candidate.ghostingRiskCalculatedAt.toISOString() : null,
  });
});

router.get("/:id/signal-intelligence", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const outcomes = await db.select().from(outcomesTable).where(eq(outcomesTable.candidateId, id)).orderBy(desc(outcomesTable.createdAt));
  const events = await db.select().from(candidateEventsTable).where(eq(candidateEventsTable.candidateId, id)).orderBy(desc(candidateEventsTable.createdAt));

  const history: CandidateActivityHistory = {
    candidate: {
      createdAt: candidate.createdAt,
      state: candidate.state,
      switchReason: candidate.switchReason,
      notes: candidate.notes,
    },
    outcomes: outcomes.map((o) => ({
      outcomeType: o.outcomeType,
      notes: o.notes,
      createdAt: o.createdAt,
    })),
    events: events.map((e) => ({
      eventType: e.eventType,
      metadata: e.metadata as Record<string, unknown> | null,
      createdAt: e.createdAt,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
    })),
    messages: [],
  };

  const timeSeries = buildCandidateTimeSeries(history);
  const dataPointCount = totalDataPoints(timeSeries);

  if (dataPointCount < 5) {
    res.json({
      hurstScore: null,
      hurstLabel: "Insufficient data",
      permutationEntropy: null,
      complexityLabel: "Insufficient data",
      regime: null,
      predatorPreset: null,
      interpretation: "Not enough engagement history to model this candidate's behavior pattern yet.",
      dataPointCount,
      sufficientData: false,
    });
    return;
  }

  // Prefer the series with the most points for Hurst analysis
  const primarySeries = [
    timeSeries.responseTimeSeries,
    timeSeries.messageLengthSeries,
    timeSeries.eventVelocitySeries,
  ].sort((a, b) => b.length - a.length)[0] ?? timeSeries.messageLengthSeries;

  const H = hurstExponent(primarySeries);
  const PE = permutationEntropy(timeSeries.messageLengthSeries);

  const volatility = computeVolatility(timeSeries.responseTimeSeries.length >= 2 ? timeSeries.responseTimeSeries : primarySeries);

  // trendShare: fraction of series steps that are increasing (positive momentum)
  let trendShare = 0.5;
  if (primarySeries.length >= 3) {
    const increasing = primarySeries.slice(1).filter((v, i) => v > (primarySeries[i] ?? 0)).length;
    trendShare = increasing / (primarySeries.length - 1);
  }

  const regime = recruitingRegime(H, volatility, trendShare);
  const hLabel = hurstLabel(H);
  const cLabel = complexityLabel(PE);
  const interpretation = generateInterpretation(H, PE, regime);

  res.json({
    hurstScore: H,
    hurstLabel: hLabel,
    permutationEntropy: PE,
    complexityLabel: cLabel,
    regime: regime.label,
    predatorPreset: regime.predatorPreset,
    regimeDescription: regime.description,
    interpretation,
    dataPointCount,
    sufficientData: true,
    volatility,
    trendShare: Math.round(trendShare * 100) / 100,
    seriesLengths: {
      responseTimeSeries: timeSeries.responseTimeSeries.length,
      messageLengthSeries: timeSeries.messageLengthSeries.length,
      eventVelocitySeries: timeSeries.eventVelocitySeries.length,
    },
  });
});

router.get("/:id/timeline", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [candidate] = await db.select({ id: candidatesTable.id }).from(candidatesTable).where(eq(candidatesTable.id, id));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const events = await db
    .select()
    .from(candidateEventsTable)
    .where(eq(candidateEventsTable.candidateId, id))
    .orderBy(desc(candidateEventsTable.createdAt));

  res.json(events.map(e => ({
    id: e.id,
    candidateId: e.candidateId,
    eventType: e.eventType,
    fromStatus: e.fromStatus ?? null,
    toStatus: e.toStatus ?? null,
    reason: e.reason ?? null,
    metadata: e.metadata ?? null,
    createdAt: e.createdAt.toISOString(),
  })));
});

export default router;
