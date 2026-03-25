import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable, outcomesTable } from "@workspace/db/schema";
import { desc } from "drizzle-orm";

const router: IRouter = Router();

router.get("/stats", async (_req, res) => {
  const candidates = await db.select().from(candidatesTable);
  const outcomes = await db.select().from(outcomesTable).orderBy(desc(outcomesTable.createdAt));

  const totalCandidates = candidates.length;
  const contactNow = candidates.filter((c) => c.outreachPriority >= 0.70).length;
  const warmUp = candidates.filter((c) => c.outreachPriority >= 0.40 && c.outreachPriority < 0.70).length;
  const parked = candidates.filter((c) => c.outreachPriority < 0.40).length;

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

  res.json({
    totalCandidates,
    contactNow,
    warmUp,
    parked,
    placed,
    avgAlphaScore,
    outcomeBreakdown,
    failurePatterns,
    recentOutcomes,
  });
});

export default router;
