import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  candidatesTable,
  outcomesTable,
  candidateEventsTable,
} from "@workspace/db/schema";
import {
  CreateCandidateBody,
  UpdateCandidateBody,
  LogOutcomeBody,
  ListCandidatesQueryParams,
} from "@workspace/api-zod";
import { eq, desc, sql } from "drizzle-orm";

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

function candidateToResponse(c: typeof candidatesTable.$inferSelect, lastOutcomeType?: string | null, outcomesCount?: number) {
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
    qualificationScore: c.qualificationScore ?? null,
    activationScore: c.activationScore ?? null,
    priorityScore: c.priorityScore ?? null,
    evidenceCount: c.evidenceCount ?? null,
    confidenceLevel: c.confidenceLevel ?? null,
    redFlagCount: c.redFlagCount ?? null,
    redFlags: c.redFlags ?? null,
    positiveSignals: c.positiveSignals ?? null,
    forkRatio: c.forkRatio ?? null,
    repoLanguages: c.repoLanguages ?? null,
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
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    lastOutcomeType: lastOutcomeType ?? null,
    outcomesCount: outcomesCount ?? 0,
  };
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

  res.json(candidates.map((c) => {
    const outcomes = outcomeByCandidateId.get(c.id) ?? [];
    return candidateToResponse(c, outcomes[0]?.outcomeType ?? null, outcomes.length);
  }));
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
  }).returning();

  await logEvent(created!.id, "imported", {
    toStatus: created!.feedStatus,
    metadata: { role: created!.role, candidateType: created!.candidateType },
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

  const outcomes = await db.select().from(outcomesTable).where(eq(outcomesTable.candidateId, id)).orderBy(desc(outcomesTable.createdAt));
  res.json(candidateToResponse(updated!, outcomes[0]?.outcomeType ?? null, outcomes.length));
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
