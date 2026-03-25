import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable, outcomesTable } from "@workspace/db/schema";
import { desc } from "drizzle-orm";

const router: IRouter = Router();

const BUCKET_LABELS: Record<string, string> = {
  underutilized_freelancers: "Underutilized Freelancers",
  active_hunters: "Active Hunters",
  silent_high_performers: "Silent High Performers",
  dach_senior_fit: "Senior DACH / Nearshore Fit",
  repo_discovery: "Repo Discovery",
};

const BUCKET_QUERY_COUNTS: Record<string, number> = {
  underutilized_freelancers: 6,
  active_hunters: 6,
  silent_high_performers: 6,
  dach_senior_fit: 6,
  repo_discovery: 5,
};

router.get("/stats", async (_req, res) => {
  const candidates = await db.select().from(candidatesTable);
  const outcomes = await db.select().from(outcomesTable).orderBy(desc(outcomesTable.createdAt));

  const activeCandidates = candidates.filter((c) => c.feedStatus === "active");
  const stagedCount = candidates.filter((c) => c.feedStatus === "staged").length;

  const totalCandidates = candidates.length;
  const contactNow = activeCandidates.filter((c) => c.outreachPriority >= 0.70).length;
  const warmUp = activeCandidates.filter((c) => c.outreachPriority >= 0.40 && c.outreachPriority < 0.70).length;
  const parked = candidates.filter((c) => c.feedStatus === "parked").length;

  const placedOutcomes = outcomes.filter((o) => o.outcomeType === "placed");
  const placed = new Set(placedOutcomes.map((o) => o.candidateId)).size;

  const avgAlphaScore = totalCandidates > 0
    ? Math.round((candidates.reduce((sum, c) => sum + c.alphaScore, 0) / totalCandidates) * 100) / 100
    : 0;

  const outcomeBreakdown: Record<string, number> = {};
  for (const o of outcomes) {
    outcomeBreakdown[o.outcomeType] = (outcomeBreakdown[o.outcomeType] ?? 0) + 1;
  }

  const failureTypes = ["no_reply", "not_now", "wrong_timing", "wrong_hook", "comp_mismatch", "process_too_slow"];
  const totalFailures = failureTypes.reduce((sum, t) => sum + (outcomeBreakdown[t] ?? 0), 0);
  const failurePatterns = failureTypes.map((t) => {
    const count = outcomeBreakdown[t] ?? 0;
    return {
      pattern: t,
      count,
      percentage: totalFailures > 0 ? Math.round((count / totalFailures) * 100) : 0,
    };
  }).filter((p) => p.count > 0).sort((a, b) => b.count - a.count);

  const recentOutcomes = outcomes.slice(0, 10).map((o) => ({
    id: o.id,
    candidateId: o.candidateId,
    outcomeType: o.outcomeType,
    channel: o.channel ?? null,
    hookUsed: o.hookUsed ?? null,
    notes: o.notes ?? null,
    createdAt: o.createdAt.toISOString(),
  }));

  // Query scoreboard: per-bucket stats for imported candidates
  const importedCandidates = candidates.filter((c) => c.importedFromBucket != null);
  const bucketSet = new Set([
    ...importedCandidates.map((c) => c.importedFromBucket!),
    ...Object.keys(BUCKET_LABELS),
  ]);

  // Build map of candidateId → outcomes for conversion funnel
  const outcomeByCandidateId = new Map<number, string[]>();
  for (const o of outcomes) {
    const existing = outcomeByCandidateId.get(o.candidateId) ?? [];
    existing.push(o.outcomeType);
    outcomeByCandidateId.set(o.candidateId, existing);
  }

  const REPLIED_TYPES = new Set(["replied", "interested"]);
  const CALL_BOOKED_TYPES = new Set(["call_booked", "booked"]);
  const CONTACTED_TYPES = new Set(["replied", "interested", "call_booked", "booked", "placed", "not_now", "wrong_timing", "wrong_hook", "comp_mismatch", "process_too_slow", "rejected_by_candidate", "no_reply"]);

  const queryScoreboard = Array.from(bucketSet).map((bucket) => {
    const bucketCandidates = importedCandidates.filter((c) => c.importedFromBucket === bucket);
    const totalFound = bucketCandidates.length;
    const qualified = bucketCandidates.filter((c) => (c.qualificationScore ?? 0) >= 60).length;
    const promoted = bucketCandidates.filter((c) => c.feedStatus === "active").length;
    const parkedCount = bucketCandidates.filter((c) => c.feedStatus === "parked").length;
    const rejectedCount = bucketCandidates.filter((c) => c.feedStatus === "rejected").length;
    const stagedInBucket = bucketCandidates.filter((c) => c.feedStatus === "staged").length;
    const queriesRun = BUCKET_QUERY_COUNTS[bucket] ?? 0;

    // Conversion funnel: contacted → replied → call_booked
    const contacted = bucketCandidates.filter((c) => {
      const cOutcomes = outcomeByCandidateId.get(c.id) ?? [];
      return cOutcomes.some((o) => CONTACTED_TYPES.has(o));
    }).length;

    const replied = bucketCandidates.filter((c) => {
      const cOutcomes = outcomeByCandidateId.get(c.id) ?? [];
      return cOutcomes.some((o) => REPLIED_TYPES.has(o));
    }).length;

    const callBooked = bucketCandidates.filter((c) => {
      const cOutcomes = outcomeByCandidateId.get(c.id) ?? [];
      return cOutcomes.some((o) => CALL_BOOKED_TYPES.has(o));
    }).length;

    const qualifiedRate = totalFound > 0 ? Math.round((qualified / totalFound) * 100) : 0;
    const promotedRate = totalFound > 0 ? Math.round((promoted / totalFound) * 100) : 0;
    const rejectedRate = totalFound > 0 ? Math.round((rejectedCount / totalFound) * 100) : 0;
    const contactedRate = promoted > 0 ? Math.round((contacted / promoted) * 100) : 0;
    const repliedRate = contacted > 0 ? Math.round((replied / contacted) * 100) : 0;
    const callBookedRate = contacted > 0 ? Math.round((callBooked / contacted) * 100) : 0;

    return {
      bucket,
      label: BUCKET_LABELS[bucket] ?? bucket,
      totalFound,
      qualified,
      promoted,
      parked: parkedCount,
      rejected: rejectedCount,
      staged: stagedInBucket,
      queriesRun,
      qualifiedRate,
      promotedRate,
      rejectedRate,
      contacted,
      replied,
      callBooked,
      contactedRate,
      repliedRate,
      callBookedRate,
    };
  }).filter((row) => row.totalFound > 0 || Object.keys(BUCKET_LABELS).includes(row.bucket));

  // Query-level scoreboard: per-query stats for maximum attribution granularity
  const queryLevelCandidates = candidates.filter((c) => c.importedFromQuery != null);
  const queryStringSet = new Set(queryLevelCandidates.map((c) => c.importedFromQuery!));

  const queryScoreboardByQuery = Array.from(queryStringSet).map((query) => {
    const qCandidates = queryLevelCandidates.filter((c) => c.importedFromQuery === query);
    const totalFound = qCandidates.length;
    const qualified = qCandidates.filter((c) => (c.qualificationScore ?? 0) >= 60).length;
    const promoted = qCandidates.filter((c) => c.feedStatus === "active").length;
    const rejectedCount = qCandidates.filter((c) => c.feedStatus === "rejected").length;
    const stagedInQuery = qCandidates.filter((c) => c.feedStatus === "staged").length;

    const contacted = qCandidates.filter((c) => {
      const cOutcomes = outcomeByCandidateId.get(c.id) ?? [];
      return cOutcomes.some((o) => CONTACTED_TYPES.has(o));
    }).length;

    const replied = qCandidates.filter((c) => {
      const cOutcomes = outcomeByCandidateId.get(c.id) ?? [];
      return cOutcomes.some((o) => REPLIED_TYPES.has(o));
    }).length;

    const callBooked = qCandidates.filter((c) => {
      const cOutcomes = outcomeByCandidateId.get(c.id) ?? [];
      return cOutcomes.some((o) => CALL_BOOKED_TYPES.has(o));
    }).length;

    const qualifiedRate = totalFound > 0 ? Math.round((qualified / totalFound) * 100) : 0;
    const promotedRate = totalFound > 0 ? Math.round((promoted / totalFound) * 100) : 0;
    const rejectedRate = totalFound > 0 ? Math.round((rejectedCount / totalFound) * 100) : 0;
    const contactedRate = promoted > 0 ? Math.round((contacted / promoted) * 100) : 0;
    const repliedRate = contacted > 0 ? Math.round((replied / contacted) * 100) : 0;
    const callBookedRate = contacted > 0 ? Math.round((callBooked / contacted) * 100) : 0;

    return {
      query,
      totalFound,
      qualified,
      promoted,
      rejected: rejectedCount,
      staged: stagedInQuery,
      qualifiedRate,
      promotedRate,
      rejectedRate,
      contacted,
      replied,
      callBooked,
      contactedRate,
      repliedRate,
      callBookedRate,
    };
  }).sort((a, b) => b.totalFound - a.totalFound).slice(0, 20);

  res.json({
    totalCandidates,
    stagedCount,
    contactNow,
    warmUp,
    parked,
    placed,
    avgAlphaScore,
    outcomeBreakdown,
    failurePatterns,
    recentOutcomes,
    queryScoreboard,
    queryScoreboardByQuery,
  });
});

export default router;
