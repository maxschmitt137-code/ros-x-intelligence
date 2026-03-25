import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable, outcomesTable, roleTemplatesTable, candidateJobMatchesTable, jobsTable, opportunitiesTable, companyTruthTable, reengagementSuggestionsTable, candidateEventsTable, ghostingSignalsTable } from "@workspace/db/schema";
import { desc, sql, eq } from "drizzle-orm";
import { FEED_RANKING_FORMULA } from "../lib/behavioral-engine.js";
import { backfillBehavioralFields } from "../lib/backfill-behavioral.js";
import { detectGhostingSignals, calculateGhostingRisk, type CandidateActivityHistory } from "../lib/ghosting-risk-engine.js";

const router: IRouter = Router();

router.post("/backfill-behavioral", async (_req, res) => {
  const result = await backfillBehavioralFields();
  res.json(result);
});

router.post("/refresh-ghosting-risk-all", async (_req, res) => {
  const activeCandidates = await db
    .select({ id: candidatesTable.id, createdAt: candidatesTable.createdAt, state: candidatesTable.state, switchReason: candidatesTable.switchReason, notes: candidatesTable.notes })
    .from(candidatesTable)
    .where(eq(candidatesTable.feedStatus, "active"));

  let processed = 0;
  let errors = 0;

  for (const candidate of activeCandidates) {
    try {
      const outcomes = await db.select({ outcomeType: outcomesTable.outcomeType, notes: outcomesTable.notes, createdAt: outcomesTable.createdAt })
        .from(outcomesTable).where(eq(outcomesTable.candidateId, candidate.id));
      const events = await db.select({ eventType: candidateEventsTable.eventType, metadata: candidateEventsTable.metadata, createdAt: candidateEventsTable.createdAt, fromStatus: candidateEventsTable.fromStatus, toStatus: candidateEventsTable.toStatus })
        .from(candidateEventsTable).where(eq(candidateEventsTable.candidateId, candidate.id));

      const history: CandidateActivityHistory = {
        candidate: {
          createdAt: candidate.createdAt,
          state: candidate.state,
          switchReason: candidate.switchReason,
          notes: candidate.notes,
        },
        outcomes: outcomes.map((o) => ({ outcomeType: o.outcomeType, notes: o.notes, createdAt: o.createdAt })),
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
        .where(eq(candidatesTable.id, candidate.id));

      if (signals.length > 0) {
        await db.delete(ghostingSignalsTable).where(eq(ghostingSignalsTable.candidateId, candidate.id));
        await db.insert(ghostingSignalsTable).values(
          signals.map((s) => ({
            candidateId: candidate.id,
            signalType: s.signalType,
            signalValue: s.signalValue,
            context: s.context,
          }))
        );
      }

      processed++;
    } catch {
      errors++;
    }
  }

  res.json({ processed, errors, total: activeCandidates.length });
});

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

const REPLIED_TYPES = new Set(["replied", "interested"]);
const CALL_BOOKED_TYPES = new Set(["call_booked", "booked"]);
const PLACED_TYPES = new Set(["placed"]);
const CONTACTED_TYPES = new Set([
  "replied", "interested", "call_booked", "booked", "placed",
  "not_now", "wrong_timing", "wrong_hook", "comp_mismatch",
  "process_too_slow", "rejected_by_candidate", "no_reply",
]);

router.get("/stats", async (_req, res) => {
  const candidates = await db.select().from(candidatesTable);
  const outcomes = await db.select().from(outcomesTable).orderBy(desc(outcomesTable.createdAt));
  const roleTemplates = await db.select().from(roleTemplatesTable);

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
    querySource: o.querySource ?? null,
    roleTemplateId: o.roleTemplateId ?? null,
    decisionSource: o.decisionSource ?? null,
    templateScoreDelta: o.templateScoreDelta ?? null,
    createdAt: o.createdAt.toISOString(),
  }));

  // Build candidateId → outcomes map for funnel calcs
  const outcomeByCandidateId = new Map<number, string[]>();
  for (const o of outcomes) {
    const existing = outcomeByCandidateId.get(o.candidateId) ?? [];
    existing.push(o.outcomeType);
    outcomeByCandidateId.set(o.candidateId, existing);
  }

  // ─── Query Scoreboard (bucket level) ───────────────────────────────────────
  const importedCandidates = candidates.filter((c) => c.importedFromBucket != null);
  const bucketSet = new Set([
    ...importedCandidates.map((c) => c.importedFromBucket!),
    ...Object.keys(BUCKET_LABELS),
  ]);

  const queryScoreboard = Array.from(bucketSet).map((bucket) => {
    const bc = importedCandidates.filter((c) => c.importedFromBucket === bucket);
    const totalFound = bc.length;
    const qualified = bc.filter((c) => (c.qualificationScore ?? 0) >= 60).length;
    const promoted = bc.filter((c) => c.feedStatus === "active").length;
    const parkedCount = bc.filter((c) => c.feedStatus === "parked").length;
    const rejectedCount = bc.filter((c) => c.feedStatus === "rejected").length;
    const stagedInBucket = bc.filter((c) => c.feedStatus === "staged").length;
    const queriesRun = BUCKET_QUERY_COUNTS[bucket] ?? 0;

    const contacted = bc.filter((c) => (outcomeByCandidateId.get(c.id) ?? []).some((o) => CONTACTED_TYPES.has(o))).length;
    const replied = bc.filter((c) => (outcomeByCandidateId.get(c.id) ?? []).some((o) => REPLIED_TYPES.has(o))).length;
    const callBooked = bc.filter((c) => (outcomeByCandidateId.get(c.id) ?? []).some((o) => CALL_BOOKED_TYPES.has(o))).length;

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
      qualifiedRate: totalFound > 0 ? Math.round((qualified / totalFound) * 100) : 0,
      promotedRate: totalFound > 0 ? Math.round((promoted / totalFound) * 100) : 0,
      rejectedRate: totalFound > 0 ? Math.round((rejectedCount / totalFound) * 100) : 0,
      contacted,
      replied,
      callBooked,
      contactedRate: promoted > 0 ? Math.round((contacted / promoted) * 100) : 0,
      repliedRate: contacted > 0 ? Math.round((replied / contacted) * 100) : 0,
      callBookedRate: contacted > 0 ? Math.round((callBooked / contacted) * 100) : 0,
    };
  }).filter((row) => row.totalFound > 0 || Object.keys(BUCKET_LABELS).includes(row.bucket));

  // ─── Query-level scoreboard ────────────────────────────────────────────────
  const queryLevelCandidates = candidates.filter((c) => c.importedFromQuery != null);
  const queryStringSet = new Set(queryLevelCandidates.map((c) => c.importedFromQuery!));

  const queryScoreboardByQuery = Array.from(queryStringSet).map((query) => {
    const qc = queryLevelCandidates.filter((c) => c.importedFromQuery === query);
    const totalFound = qc.length;
    const qualified = qc.filter((c) => (c.qualificationScore ?? 0) >= 60).length;
    const promoted = qc.filter((c) => c.feedStatus === "active").length;
    const rejectedCount = qc.filter((c) => c.feedStatus === "rejected").length;
    const stagedInQuery = qc.filter((c) => c.feedStatus === "staged").length;

    const contacted = qc.filter((c) => (outcomeByCandidateId.get(c.id) ?? []).some((o) => CONTACTED_TYPES.has(o))).length;
    const replied = qc.filter((c) => (outcomeByCandidateId.get(c.id) ?? []).some((o) => REPLIED_TYPES.has(o))).length;
    const callBooked = qc.filter((c) => (outcomeByCandidateId.get(c.id) ?? []).some((o) => CALL_BOOKED_TYPES.has(o))).length;

    return {
      query,
      totalFound,
      qualified,
      promoted,
      rejected: rejectedCount,
      staged: stagedInQuery,
      qualifiedRate: totalFound > 0 ? Math.round((qualified / totalFound) * 100) : 0,
      promotedRate: totalFound > 0 ? Math.round((promoted / totalFound) * 100) : 0,
      rejectedRate: totalFound > 0 ? Math.round((rejectedCount / totalFound) * 100) : 0,
      contacted,
      replied,
      callBooked,
      contactedRate: promoted > 0 ? Math.round((contacted / promoted) * 100) : 0,
      repliedRate: contacted > 0 ? Math.round((replied / contacted) * 100) : 0,
      callBookedRate: contacted > 0 ? Math.round((callBooked / contacted) * 100) : 0,
    };
  }).sort((a, b) => b.totalFound - a.totalFound).slice(0, 20);

  // ─── Template Performance Analytics ───────────────────────────────────────
  const templateById = new Map(roleTemplates.map((t) => [t.id, t]));

  // Collect all template IDs seen across candidates + outcomes
  const templateIdSet = new Set<number>();
  for (const c of candidates) {
    if (c.importedWithRoleTemplateId) templateIdSet.add(c.importedWithRoleTemplateId);
  }
  for (const o of outcomes) {
    if (o.roleTemplateId) templateIdSet.add(o.roleTemplateId);
  }

  const templatePerformance = Array.from(templateIdSet).map((tplId) => {
    const tpl = templateById.get(tplId);
    const tplName = tpl?.name ?? `Template #${tplId}`;

    // Candidates imported under this template
    const tplCandidates = candidates.filter((c) => c.importedWithRoleTemplateId === tplId);
    const imported = tplCandidates.length;
    const promoted = tplCandidates.filter((c) => c.feedStatus === "active").length;
    const avgQualScore = imported > 0
      ? Math.round(tplCandidates.reduce((s, c) => s + (c.qualificationScore ?? 0), 0) / imported)
      : 0;
    const avgPlacementEnergy = imported > 0
      ? Math.round(tplCandidates.reduce((s, c) => s + c.placementEnergy, 0) / imported)
      : 0;

    // Outcomes attributed to this template (by roleTemplateId on outcomes)
    const tplOutcomes = outcomes.filter((o) => o.roleTemplateId === tplId);
    const contactedCandidateIds = new Set(tplOutcomes.filter((o) => CONTACTED_TYPES.has(o.outcomeType)).map((o) => o.candidateId));
    const repliedCandidateIds = new Set(tplOutcomes.filter((o) => REPLIED_TYPES.has(o.outcomeType)).map((o) => o.candidateId));
    const bookedCandidateIds = new Set(tplOutcomes.filter((o) => CALL_BOOKED_TYPES.has(o.outcomeType)).map((o) => o.candidateId));
    const placedCandidateIds = new Set(tplOutcomes.filter((o) => PLACED_TYPES.has(o.outcomeType)).map((o) => o.candidateId));

    const contacted = contactedCandidateIds.size;
    const replied = repliedCandidateIds.size;
    const booked = bookedCandidateIds.size;
    const placedCount = placedCandidateIds.size;

    // Hook × Channel matrix for this template
    type MatrixKey = string;
    const matrix = new Map<MatrixKey, { count: number; booked: number; replied: number }>();
    for (const o of tplOutcomes) {
      const hook = o.hookUsed ?? "unknown";
      const channel = o.channel ?? "unknown";
      const key: MatrixKey = `${hook}||${channel}`;
      const entry = matrix.get(key) ?? { count: 0, booked: 0, replied: 0 };
      entry.count++;
      if (CALL_BOOKED_TYPES.has(o.outcomeType)) entry.booked++;
      if (REPLIED_TYPES.has(o.outcomeType)) entry.replied++;
      matrix.set(key, entry);
    }

    const hookChannelMatrix = Array.from(matrix.entries()).map(([key, val]) => {
      const [hook, channel] = key.split("||");
      const conversionRate = val.count > 0 ? Math.round((val.booked / val.count) * 100) : 0;
      const confidence = val.count >= 10 ? "high" : val.count >= 3 ? "medium" : "low";
      return { hook: hook!, channel: channel!, count: val.count, booked: val.booked, replied: val.replied, conversionRate, sampleSize: val.count, confidence };
    }).sort((a, b) => {
      // Prioritise rows with at least 2 outcomes; push low-sample rows to the bottom
      const aQualified = a.sampleSize >= 2 ? 1 : 0;
      const bQualified = b.sampleSize >= 2 ? 1 : 0;
      if (bQualified !== aQualified) return bQualified - aQualified;
      // Among qualified rows: sort by conversion rate descending, break ties by sample size
      if (b.conversionRate !== a.conversionRate) return b.conversionRate - a.conversionRate;
      return b.sampleSize - a.sampleSize;
    });

    // bestCombo: highest conversion rate with minimum sample size (>=2), else null
    const bestCombo = hookChannelMatrix.find((r) => r.sampleSize >= 2) ?? null;

    // Best-performing hook by booking rate (min 2 outcomes)
    const hookMap = new Map<string, { count: number; booked: number }>();
    for (const o of tplOutcomes) {
      if (!o.hookUsed) continue;
      const e = hookMap.get(o.hookUsed) ?? { count: 0, booked: 0 };
      e.count++;
      if (CALL_BOOKED_TYPES.has(o.outcomeType)) e.booked++;
      hookMap.set(o.hookUsed, e);
    }
    const bestHook = Array.from(hookMap.entries())
      .filter(([, v]) => v.count >= 2)
      .sort((a, b) => (b[1].booked / b[1].count) - (a[1].booked / a[1].count))[0]?.[0] ?? null;

    // Best-performing channel
    const channelMap = new Map<string, { count: number; booked: number }>();
    for (const o of tplOutcomes) {
      if (!o.channel) continue;
      const e = channelMap.get(o.channel) ?? { count: 0, booked: 0 };
      e.count++;
      if (CALL_BOOKED_TYPES.has(o.outcomeType)) e.booked++;
      channelMap.set(o.channel, e);
    }
    const bestChannel = Array.from(channelMap.entries())
      .filter(([, v]) => v.count >= 2)
      .sort((a, b) => (b[1].booked / b[1].count) - (a[1].booked / a[1].count))[0]?.[0] ?? null;

    // Full stage-transition rates
    const promotedRate = imported > 0 ? Math.round((promoted / imported) * 100) : 0;
    const contactedRate = promoted > 0 ? Math.round((contacted / promoted) * 100) : 0;
    const repliedRate = contacted > 0 ? Math.round((replied / contacted) * 100) : 0;
    const bookedRate = replied > 0 ? Math.round((booked / replied) * 100) : 0;
    const placedRate = booked > 0 ? Math.round((placedCount / booked) * 100) : 0;
    const importToBookedRate = imported > 0 ? Math.round((booked / imported) * 100) : 0;
    const contactToBookedRate = contacted > 0 ? Math.round((booked / contacted) * 100) : 0;
    const contactToRepliedRate = contacted > 0 ? Math.round((replied / contacted) * 100) : 0;

    return {
      templateId: tplId,
      templateName: tplName,
      imported,
      promoted,
      contacted,
      replied,
      booked,
      placed: placedCount,
      avgQualScore,
      avgPlacementEnergy,
      promotedRate,
      contactedRate,
      repliedRate,
      bookedRate,
      placedRate,
      importToBookedRate,
      contactToBookedRate,
      contactToRepliedRate,
      bestHook,
      bestChannel,
      bestCombo: bestCombo ? `${bestCombo.hook} + ${bestCombo.channel}` : null,
      hookChannelMatrix,
    };
  }).sort((a, b) => b.imported - a.imported);

  // ─── Auto-Learning Insights ────────────────────────────────────────────────
  const autoInsights: string[] = [];

  for (const tpl of templatePerformance) {
    // High import but low booking conversion
    if (tpl.imported >= 3 && tpl.importToBookedRate < 15 && tpl.booked === 0) {
      autoInsights.push(
        `Template "${tpl.templateName}" has ${tpl.imported} imports but no bookings yet — hook/channel mix may need adjustment.`
      );
    }

    // Best performing combo
    if (tpl.booked >= 2 && tpl.bestCombo) {
      autoInsights.push(
        `Template "${tpl.templateName}" converts best with ${tpl.bestCombo} (${tpl.contactToBookedRate}% contact→booked rate).`
      );
    }

    // High contact-to-reply rate
    if (tpl.contacted >= 3 && tpl.contactToRepliedRate >= 50) {
      autoInsights.push(
        `Template "${tpl.templateName}" drives strong reply rates (${tpl.contactToRepliedRate}% of contacted candidates reply).`
      );
    }

    // Low contact rate on promoted candidates
    if (tpl.promoted >= 5 && tpl.contacted === 0) {
      autoInsights.push(
        `Template "${tpl.templateName}" has ${tpl.promoted} promoted candidates that have never been contacted.`
      );
    }
  }

  // Global insights from outcome patterns
  const wrongHookCount = outcomeBreakdown["wrong_hook"] ?? 0;
  const totalOutcomes = outcomes.length;
  if (totalOutcomes >= 10 && wrongHookCount / totalOutcomes > 0.20) {
    autoInsights.push(
      `Wrong hook accounts for ${Math.round((wrongHookCount / totalOutcomes) * 100)}% of all outcomes — review hook recommendations across templates.`
    );
  }

  // Contactability signal: candidates with no email or email-alternative
  const lowContactabilityImported = candidates.filter(
    (c) => c.importedWithRoleTemplateId != null && (c.contactability ?? 0) < 0.3
  ).length;
  if (lowContactabilityImported >= 3) {
    autoInsights.push(
      `${lowContactabilityImported} template-imported candidates have low contactability — adjust template filters to prioritize reachable profiles.`
    );
  }

  // Fallback insights when no template data yet — always ensure at least 2 insights
  if (autoInsights.length < 2) {
    const totalContacted = outcomes.filter((o) => CONTACTED_TYPES.has(o.outcomeType)).length;
    const totalReplied = outcomes.filter((o) => REPLIED_TYPES.has(o.outcomeType)).length;
    const totalBooked = outcomes.filter((o) => CALL_BOOKED_TYPES.has(o.outcomeType)).length;

    if (totalContacted >= 3 && autoInsights.length === 0) {
      const replyRate = totalContacted > 0 ? Math.round((totalReplied / totalContacted) * 100) : 0;
      autoInsights.push(
        `Overall reply rate is ${replyRate}% across ${totalContacted} contacted candidates — log more outcomes with hook/channel tags to unlock template-level breakdown.`
      );
    }

    if (autoInsights.length < 2) {
      const promoted = candidates.filter((c) => c.feedStatus === "active").length;
      const staged = candidates.filter((c) => c.feedStatus === "staged").length;
      if (staged > 0) {
        autoInsights.push(
          `${staged} candidates are staged awaiting review. ${promoted} are active in the pipeline — select a Role Template when importing to unlock template scoring and attribution.`
        );
      } else if (totalCandidates > 0) {
        autoInsights.push(
          `${totalCandidates} candidates tracked. Use the Scout page with a Role Template selected to enable template scoring, per-signal breakdowns, and this learning loop.`
        );
      } else {
        autoInsights.push(
          "No candidates imported yet. Use the Scout page with a Role Template to discover talent and activate the learning loop."
        );
      }
    }

    if (autoInsights.length < 2) {
      if (totalBooked > 0) {
        autoInsights.push(
          `${totalBooked} call(s) booked so far. Attach a Role Template to each outreach to track which templates drive the highest booking rates.`
        );
      } else {
        autoInsights.push(
          "No calls booked yet. Log outcomes with hook and channel data to surface which combinations perform best."
        );
      }
    }
  }

  // Limit to 4 most relevant insights
  const finalInsights = autoInsights.slice(0, 4);

  // ─── Park Reasons Breakdown ───────────────────────────────────────────────
  // Parked candidates: group by switchReason (used as park reason)
  const parkedCandidates = candidates.filter((c) => c.feedStatus === "parked");
  const parkReasonMap = new Map<string, number>();
  for (const c of parkedCandidates) {
    const reason = c.switchReason ?? c.notes ?? "No reason given";
    const key = reason.length > 40 ? reason.slice(0, 40) + "…" : reason;
    parkReasonMap.set(key, (parkReasonMap.get(key) ?? 0) + 1);
  }
  // Also bucket parked candidates by common outreach failure reasons
  for (const o of outcomes) {
    const c = candidates.find((c) => c.id === o.candidateId && c.feedStatus === "parked");
    if (!c) continue;
    const failureReasonMap: Record<string, string> = {
      not_now: "Not now",
      wrong_timing: "Wrong timing",
      wrong_hook: "Wrong hook",
      comp_mismatch: "Comp mismatch",
      process_too_slow: "Process too slow",
      rejected_by_candidate: "Rejected by candidate",
      no_reply: "No reply",
    };
    const reason = failureReasonMap[o.outcomeType];
    if (reason) {
      parkReasonMap.set(reason, (parkReasonMap.get(reason) ?? 0) + 1);
    }
  }

  const parkReasonsBreakdown = Array.from(parkReasonMap.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // ─── Match Performance Summary ────────────────────────────────────────────
  const allMatches = await db.select().from(candidateJobMatchesTable).orderBy(desc(candidateJobMatchesTable.finalMatchScore));
  const allJobs = await db.select().from(jobsTable);

  let matchPerformance: {
    avgFinalMatchScore: number;
    avgCloseProbability: number;
    totalMatches: number;
    topJobsByMatchCount: Array<{ jobId: number; jobTitle: string; company: string; matchCount: number; avgScore: number }>;
  } | null = null;

  if (allMatches.length > 0) {
    const avgFinalMatchScore =
      Math.round((allMatches.reduce((s, m) => s + m.finalMatchScore, 0) / allMatches.length) * 100) / 100;
    const avgCloseProbability =
      Math.round((allMatches.reduce((s, m) => s + m.closeProbability, 0) / allMatches.length) * 100) / 100;

    const jobMatchCount = new Map<number, { count: number; scoreSum: number }>();
    for (const m of allMatches) {
      const entry = jobMatchCount.get(m.jobId) ?? { count: 0, scoreSum: 0 };
      entry.count++;
      entry.scoreSum += m.finalMatchScore;
      jobMatchCount.set(m.jobId, entry);
    }

    const jobById = new Map(allJobs.map((j) => [j.id, j]));
    const topJobsByMatchCount = Array.from(jobMatchCount.entries())
      .map(([jobId, { count, scoreSum }]) => {
        const j = jobById.get(jobId);
        return {
          jobId,
          jobTitle: j?.title ?? `Job #${jobId}`,
          company: j?.company ?? "Unknown",
          matchCount: count,
          avgScore: Math.round((scoreSum / count) * 100) / 100,
        };
      })
      .sort((a, b) => b.matchCount - a.matchCount)
      .slice(0, 3);

    matchPerformance = {
      avgFinalMatchScore,
      avgCloseProbability,
      totalMatches: allMatches.length,
      topJobsByMatchCount,
    };
  }

  // ─── Opportunity Intel ─────────────────────────────────────────────────────
  const topOpportunities = await db
    .select()
    .from(opportunitiesTable)
    .orderBy(desc(opportunitiesTable.expectedValue), desc(opportunitiesTable.opportunityScore))
    .limit(5);

  // Company truth leaderboard
  const companyTruths = await db
    .select()
    .from(companyTruthTable)
    .orderBy(desc(companyTruthTable.responseSpeedScore))
    .limit(10);

  // Reengagement conversion stats
  const allSuggestions = await db.select().from(reengagementSuggestionsTable);
  const reengagementTotal = allSuggestions.length;
  const reengagementActed = allSuggestions.filter((s) => s.isActed === 1).length;
  const reengagementConversionRate =
    reengagementTotal > 0 ? Math.round((reengagementActed / reengagementTotal) * 100) : 0;

  // Best company types (by silentHighPerformerFitScore and freelancerFitScore)
  const bestForSilentHighPerformers = companyTruths
    .sort((a, b) => b.silentHighPerformerFitScore - a.silentHighPerformerFitScore)
    .slice(0, 3)
    .map((c) => ({ company: c.company, score: c.silentHighPerformerFitScore }));

  const bestForFreelancers = [...companyTruths]
    .sort((a, b) => b.freelancerFitScore - a.freelancerFitScore)
    .slice(0, 3)
    .map((c) => ({ company: c.company, score: c.freelancerFitScore }));

  // ─── KPI Dashboard ────────────────────────────────────────────────────────
  const totalContacted = outcomes.filter((o) => CONTACTED_TYPES.has(o.outcomeType)).length;
  const totalReplied = outcomes.filter((o) => REPLIED_TYPES.has(o.outcomeType)).length;
  const totalBooked = outcomes.filter((o) => CALL_BOOKED_TYPES.has(o.outcomeType)).length;
  const totalPlaced = outcomes.filter((o) => PLACED_TYPES.has(o.outcomeType)).length;
  const totalInterested = outcomes.filter((o) => o.outcomeType === "interested").length;

  const replyRate = totalContacted > 0 ? Math.round((totalReplied / totalContacted) * 100) : 0;
  const interestedRate = totalContacted > 0 ? Math.round((totalInterested / totalContacted) * 100) : 0;
  const bookedCallRate = totalContacted > 0 ? Math.round((totalBooked / totalContacted) * 100) : 0;
  const placementRate = totalBooked > 0 ? Math.round((totalPlaced / totalBooked) * 100) : 0;

  const avgExpectedValuePerCandidate = activeCandidates.length > 0
    ? Math.round(
        activeCandidates.reduce((sum, c) => {
          const baseAnnual = 60000 + c.alphaScore * 60000;
          const fee = baseAnnual * 0.2;
          const closeProbability = Math.min(
            (c.state === "URGENT" ? 1.0 : c.state === "SWITCHING" ? 0.85 : c.state === "OPENING" ? 0.55 : 0.25) * 0.6 +
            c.contactability * 0.25 + c.switchProbability * 0.15,
            1.0
          );
          return sum + fee * closeProbability;
        }, 0) / activeCandidates.length
      )
    : 0;

  const top20Candidates = activeCandidates
    .sort((a, b) => (b.priorityScore ?? b.outreachPriority) - (a.priorityScore ?? a.outreachPriority))
    .slice(0, 20);
  const top20Ids = new Set(top20Candidates.map((c) => c.id));
  const top20Converted = outcomes.filter(
    (o) => top20Ids.has(o.candidateId) && (REPLIED_TYPES.has(o.outcomeType) || CALL_BOOKED_TYPES.has(o.outcomeType) || PLACED_TYPES.has(o.outcomeType))
  );
  const precision20Ids = new Set(top20Converted.map((o) => o.candidateId));
  const precision20 = Math.round((precision20Ids.size / Math.max(top20Candidates.length, 1)) * 100);

  const kpiDashboard = {
    replyRate,
    interestedRate,
    bookedCallRate,
    placementRate,
    totalContacted,
    totalReplied,
    totalInterested,
    totalBooked,
    totalPlaced,
    avgExpectedValuePerCandidate,
    precision20,
  };

  // ─── Hook Optimization Learning Loop ──────────────────────────────────────
  // Compute hook performance per phase (using candidate.phase stored on record)
  const candidateById = new Map(candidates.map(c => [c.id, c]));
  type HookPhaseKey = string;
  const hookPhaseMap = new Map<HookPhaseKey, { count: number; replied: number; booked: number; placed: number }>();

  for (const outcome of outcomes) {
    if (!outcome.hookUsed) continue;
    const candidate = candidateById.get(outcome.candidateId);
    const phase = candidate?.phase ?? "Stable";
    const hook = outcome.hookUsed;
    const key: HookPhaseKey = `${hook}||${phase}`;
    const entry = hookPhaseMap.get(key) ?? { count: 0, replied: 0, booked: 0, placed: 0 };
    entry.count++;
    if (REPLIED_TYPES.has(outcome.outcomeType)) entry.replied++;
    if (CALL_BOOKED_TYPES.has(outcome.outcomeType)) entry.booked++;
    if (PLACED_TYPES.has(outcome.outcomeType)) entry.placed++;
    hookPhaseMap.set(key, entry);
  }

  const hookPerformance = Array.from(hookPhaseMap.entries()).map(([key, val]) => {
    const [hook, phase] = key.split("||");
    return {
      hook: hook ?? "unknown",
      phase: phase ?? "Stable",
      count: val.count,
      replyRate: val.count > 0 ? Math.round((val.replied / val.count) * 100) : 0,
      bookingRate: val.count > 0 ? Math.round((val.booked / val.count) * 100) : 0,
      placementRate: val.count > 0 ? Math.round((val.placed / val.count) * 100) : 0,
      confidence: val.count >= 10 ? "high" : val.count >= 3 ? "medium" : "low",
    };
  }).sort((a, b) => b.count - a.count);

  // Find best hook per phase (min 2 outcomes)
  const bestHookPerPhase: Record<string, string | null> = {};
  for (const entry of hookPerformance) {
    if (entry.count < 2) continue;
    const existing = bestHookPerPhase[entry.phase];
    if (!existing) {
      bestHookPerPhase[entry.phase] = entry.hook;
    }
  }

  // ─── Behavioral Phase Distribution ────────────────────────────────────────
  const phaseDistribution: Record<string, number> = {};
  for (const c of candidates) {
    const phase = c.phase ?? "Stable";
    phaseDistribution[phase] = (phaseDistribution[phase] ?? 0) + 1;
  }

  // ─── Feed Ranking Formula ─────────────────────────────────────────────────
  const feedRankingFormula = FEED_RANKING_FORMULA;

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
    templatePerformance,
    autoInsights: finalInsights,
    parkReasonsBreakdown,
    matchPerformance,
    topOpportunities,
    companyTruthLeaderboard: companyTruths,
    bestForSilentHighPerformers,
    bestForFreelancers,
    reengagementStats: {
      total: reengagementTotal,
      acted: reengagementActed,
      conversionRate: reengagementConversionRate,
    },
    kpiDashboard,
    hookPerformance,
    bestHookPerPhase,
    phaseDistribution,
    feedRankingFormula,
  });
});

export default router;
