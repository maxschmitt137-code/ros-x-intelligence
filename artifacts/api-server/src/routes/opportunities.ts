import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  candidatesTable,
  opportunitiesTable,
  companyTruthTable,
  reengagementSuggestionsTable,
  outcomesTable,
  roleTemplatesTable,
} from "@workspace/db/schema";
import { eq, desc, and, sql, inArray } from "drizzle-orm";
import { computeOpportunityScores, computeReengagement } from "../lib/scoring-engine";

const router: IRouter = Router();

router.get("/opportunities", async (_req, res) => {
  const opportunities = await db
    .select()
    .from(opportunitiesTable)
    .orderBy(desc(opportunitiesTable.expectedValue), desc(opportunitiesTable.opportunityScore))
    .limit(100);

  const candidateIds = [...new Set(opportunities.map((o) => o.candidateId))];
  const candidates =
    candidateIds.length > 0
      ? await db
          .select()
          .from(candidatesTable)
          .where(inArray(candidatesTable.id, candidateIds))
      : [];

  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  const enriched = opportunities.map((opp) => ({
    ...opp,
    candidate: candidateMap.get(opp.candidateId) ?? null,
  }));

  res.json(enriched);
});

router.get("/opportunities/today", async (_req, res) => {
  const opportunities = await db
    .select()
    .from(opportunitiesTable)
    .orderBy(desc(opportunitiesTable.expectedValue), desc(opportunitiesTable.opportunityScore))
    .limit(20);

  const candidateIds = [...new Set(opportunities.map((o) => o.candidateId))];
  const candidates =
    candidateIds.length > 0
      ? await db
          .select()
          .from(candidatesTable)
          .where(inArray(candidatesTable.id, candidateIds))
      : [];

  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  const top5 = opportunities
    .map((opp) => ({
      ...opp,
      candidate: candidateMap.get(opp.candidateId) ?? null,
    }))
    .slice(0, 5);

  res.json(top5);
});

router.post("/jobs/:id/opportunities", async (req, res) => {
  const jobId = Number(req.params.id);
  const body = req.body as {
    company?: string;
    title?: string;
    mustHaveStack?: string[];
    estimatedFee?: number;
    hookType?: string;
    channel?: string;
  };

  const candidates = await db
    .select()
    .from(candidatesTable)
    .where(
      and(
        eq(candidatesTable.feedStatus, "active"),
      )
    );

  const companyName = body.company ?? "Unknown Company";
  const companyTruths = await db
    .select()
    .from(companyTruthTable)
    .where(eq(companyTruthTable.company, companyName));
  const companyTruth = companyTruths[0] ?? null;

  const job = {
    id: jobId,
    title: body.title ?? "Unknown Role",
    company: companyName,
    mustHaveStack: body.mustHaveStack ?? [],
    estimatedFee: body.estimatedFee ?? 15000,
    hookType: body.hookType,
    channel: body.channel,
  };

  const results = [];
  for (const candidate of candidates) {
    const scores = computeOpportunityScores({ candidate, job, companyTruth });

    const existing = await db
      .select()
      .from(opportunitiesTable)
      .where(
        and(
          eq(opportunitiesTable.candidateId, candidate.id),
          eq(opportunitiesTable.company, companyName),
          eq(opportunitiesTable.hookType, scores.hookType),
          eq(opportunitiesTable.channel, scores.channel),
        )
      )
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(opportunitiesTable)
        .set({
          jobId,
          matchFitScore: scores.matchFitScore,
          timingReadinessScore: scores.timingReadinessScore,
          closeProbabilityScore: scores.closeProbabilityScore,
          companyQualityScore: scores.companyQualityScore,
          reachabilityScore: scores.reachabilityScore,
          strategicValueScore: scores.strategicValueScore,
          opportunityScore: scores.opportunityScore,
          estimatedFee: scores.estimatedFee,
          expectedValue: scores.expectedValue,
          confidenceLevel: scores.confidenceLevel,
          evidenceCount: scores.evidenceCount,
          missingSignals: scores.missingSignals,
          whyNow: scores.whyNow,
          counterEvidence: scores.counterEvidence,
          decisionSentence: scores.decisionSentence ?? null,
          recommendedAction: scores.recommendedAction,
          updatedAt: new Date(),
        })
        .where(eq(opportunitiesTable.id, existing[0]!.id))
        .returning();
      results.push(updated[0]);
    } else {
      const inserted = await db
        .insert(opportunitiesTable)
        .values({
          candidateId: candidate.id,
          jobId,
          company: companyName,
          hookType: scores.hookType,
          channel: scores.channel,
          matchFitScore: scores.matchFitScore,
          timingReadinessScore: scores.timingReadinessScore,
          closeProbabilityScore: scores.closeProbabilityScore,
          companyQualityScore: scores.companyQualityScore,
          reachabilityScore: scores.reachabilityScore,
          strategicValueScore: scores.strategicValueScore,
          opportunityScore: scores.opportunityScore,
          estimatedFee: scores.estimatedFee,
          expectedValue: scores.expectedValue,
          confidenceLevel: scores.confidenceLevel,
          evidenceCount: scores.evidenceCount,
          missingSignals: scores.missingSignals,
          whyNow: scores.whyNow,
          counterEvidence: scores.counterEvidence,
          decisionSentence: scores.decisionSentence ?? null,
          recommendedAction: scores.recommendedAction,
        })
        .returning();
      results.push(inserted[0]);
    }
  }

  res.json({ computed: results.length, opportunities: results });
});

router.get("/companies/truth", async (_req, res) => {
  const truths = await db
    .select()
    .from(companyTruthTable)
    .orderBy(desc(companyTruthTable.responseSpeedScore));
  res.json(truths);
});

router.post("/companies/truth", async (req, res) => {
  const body = req.body as {
    company: string;
    responseSpeedScore?: number;
    offerAcceptanceScore?: number;
    processQualityScore?: number;
    roleClarityScore?: number;
    candidateDropoffRisk?: number;
    freelancerFitScore?: number;
    silentHighPerformerFitScore?: number;
    underutilizedFreelancerFitScore?: number;
    averageTimeToDecision?: number;
    notes?: string;
  };

  if (!body.company) {
    return res.status(400).json({ error: "company is required" });
  }

  const existing = await db
    .select()
    .from(companyTruthTable)
    .where(eq(companyTruthTable.company, body.company))
    .limit(1);

  if (existing.length > 0) {
    const updated = await db
      .update(companyTruthTable)
      .set({
        ...(body.responseSpeedScore !== undefined && { responseSpeedScore: body.responseSpeedScore }),
        ...(body.offerAcceptanceScore !== undefined && { offerAcceptanceScore: body.offerAcceptanceScore }),
        ...(body.processQualityScore !== undefined && { processQualityScore: body.processQualityScore }),
        ...(body.roleClarityScore !== undefined && { roleClarityScore: body.roleClarityScore }),
        ...(body.candidateDropoffRisk !== undefined && { candidateDropoffRisk: body.candidateDropoffRisk }),
        ...(body.freelancerFitScore !== undefined && { freelancerFitScore: body.freelancerFitScore }),
        ...(body.silentHighPerformerFitScore !== undefined && { silentHighPerformerFitScore: body.silentHighPerformerFitScore }),
        ...(body.underutilizedFreelancerFitScore !== undefined && { underutilizedFreelancerFitScore: body.underutilizedFreelancerFitScore }),
        ...(body.averageTimeToDecision !== undefined && { averageTimeToDecision: body.averageTimeToDecision }),
        ...(body.notes !== undefined && { notes: body.notes }),
        updatedAt: new Date(),
      })
      .where(eq(companyTruthTable.id, existing[0]!.id))
      .returning();
    return res.json(updated[0]);
  }

  const inserted = await db
    .insert(companyTruthTable)
    .values({
      company: body.company,
      responseSpeedScore: body.responseSpeedScore ?? 0.5,
      offerAcceptanceScore: body.offerAcceptanceScore ?? 0.5,
      processQualityScore: body.processQualityScore ?? 0.5,
      roleClarityScore: body.roleClarityScore ?? 0.5,
      candidateDropoffRisk: body.candidateDropoffRisk ?? 0.3,
      freelancerFitScore: body.freelancerFitScore ?? 0.5,
      silentHighPerformerFitScore: body.silentHighPerformerFitScore ?? 0.5,
      underutilizedFreelancerFitScore: body.underutilizedFreelancerFitScore ?? 0.5,
      averageTimeToDecision: body.averageTimeToDecision,
      notes: body.notes,
    })
    .returning();
  res.status(201).json(inserted[0]);
});

router.post("/candidates/:id/reanimate", async (req, res) => {
  const candidateId = Number(req.params.id);
  const body = req.body as { newJobAvailable?: boolean; marketPressureHigh?: boolean };

  const candidates = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.id, candidateId))
    .limit(1);

  if (candidates.length === 0) {
    return res.status(404).json({ error: "Candidate not found" });
  }

  const candidate = candidates[0]!;

  const outcomes = await db
    .select()
    .from(outcomesTable)
    .where(eq(outcomesTable.candidateId, candidateId))
    .orderBy(desc(outcomesTable.createdAt))
    .limit(1);

  const lastOutcome = outcomes[0];
  const lastOutcomeType = lastOutcome?.outcomeType ?? null;
  let daysSinceLastOutreach: number | null = null;
  if (candidate.lastOutreach) {
    daysSinceLastOutreach = Math.floor(
      (Date.now() - new Date(candidate.lastOutreach).getTime()) / (1000 * 60 * 60 * 24)
    );
  }

  const suggestion = computeReengagement({
    candidate,
    lastOutcomeType,
    daysSinceLastOutreach,
    newJobAvailable: body.newJobAvailable ?? false,
    marketPressureHigh: body.marketPressureHigh ?? false,
  });

  if (suggestion.shouldReengage) {
    await db.insert(reengagementSuggestionsTable).values({
      candidateId,
      suggestedHook: suggestion.suggestedHook,
      suggestedChannel: suggestion.suggestedChannel,
      triggerReason: suggestion.triggerReason,
      urgencyLevel: suggestion.urgencyLevel,
      confidenceLevel: suggestion.confidenceLevel,
    });
  }

  res.json({
    candidateId,
    ...suggestion,
    lastOutcomeType,
    daysSinceLastOutreach,
  });
});

router.get("/reengagement/suggestions", async (_req, res) => {
  const suggestions = await db
    .select()
    .from(reengagementSuggestionsTable)
    .where(eq(reengagementSuggestionsTable.isActed, 0))
    .orderBy(desc(reengagementSuggestionsTable.createdAt))
    .limit(50);

  const candidateIds = [...new Set(suggestions.map((s) => s.candidateId))];
  const candidates =
    candidateIds.length > 0
      ? await db
          .select()
          .from(candidatesTable)
          .where(inArray(candidatesTable.id, candidateIds))
      : [];

  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  const enriched = suggestions.map((s) => ({
    ...s,
    candidate: candidateMap.get(s.candidateId) ?? null,
  }));

  res.json(enriched);
});

router.post("/opportunities/:id/act", async (req, res) => {
  const opportunityId = Number(req.params.id);
  const body = req.body as {
    hookUsed?: string;
    channelUsed?: string;
    outcome?: string;
    decisionSource?: "system_default" | "template_override" | "operator_override";
  };

  const updated = await db
    .update(opportunitiesTable)
    .set({
      hookUsed: body.hookUsed,
      channelUsed: body.channelUsed,
      outcome: body.outcome,
      decisionSource: body.decisionSource ?? "system_default",
      actedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(opportunitiesTable.id, opportunityId))
    .returning();

  if (updated.length === 0) {
    return res.status(404).json({ error: "Opportunity not found" });
  }

  res.json(updated[0]);
});

router.get("/reengagement/stats", async (_req, res) => {
  const all = await db.select().from(reengagementSuggestionsTable);
  const total = all.length;
  const acted = all.filter((s) => s.isActed === 1).length;
  const conversionRate = total > 0 ? Math.round((acted / total) * 100) : 0;

  const byUrgency: Record<string, number> = {};
  for (const s of all) {
    byUrgency[s.urgencyLevel] = (byUrgency[s.urgencyLevel] ?? 0) + 1;
  }

  res.json({ total, acted, conversionRate, byUrgency });
});

export default router;
