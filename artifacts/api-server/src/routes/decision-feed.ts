import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  candidatesTable,
  outcomesTable,
  nbaEventsTable,
  contactScheduleTable,
} from "@workspace/db/schema";
import { eq, and, desc, isNull } from "drizzle-orm";
import {
  computeActionEV,
  type ActionType,
  type CandidateScores,
  ACTION_TYPE_LABELS,
} from "../lib/nba-engine.js";

const router: IRouter = Router();

const ALL_ACTION_TYPES: ActionType[] = [
  "first_touch",
  "follow_up",
  "re_engage",
  "address_objection",
  "push_to_close",
];

const ACTION_BADGE_COLORS: Record<ActionType, string> = {
  first_touch: "primary",
  follow_up: "warning",
  re_engage: "purple",
  address_objection: "destructive",
  push_to_close: "success",
};

router.get("/decision-feed", async (_req, res) => {
  const candidates = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.feedStatus, "active"));

  const outcomes = await db
    .select()
    .from(outcomesTable)
    .orderBy(desc(outcomesTable.createdAt));

  const schedules = await db
    .select()
    .from(contactScheduleTable)
    .where(isNull(contactScheduleTable.sentAt));

  const candidateOutcomeMap = new Map<number, typeof outcomes>();
  for (const outcome of outcomes) {
    const existing = candidateOutcomeMap.get(outcome.candidateId) ?? [];
    existing.push(outcome);
    candidateOutcomeMap.set(outcome.candidateId, existing);
  }

  const candidateScheduleMap = new Map<number, typeof schedules>();
  for (const sched of schedules) {
    const existing = candidateScheduleMap.get(sched.candidateId) ?? [];
    existing.push(sched);
    candidateScheduleMap.set(sched.candidateId, existing);
  }

  type ActionCard = {
    candidateId: number;
    candidateName: string;
    avatarUrl: string | null;
    role: string | null;
    company: string | null;
    actionType: ActionType;
    actionLabel: string;
    actionColor: string;
    channel: string;
    ev: number;
    successProb: number;
    placementValue: number;
    frictionCost: number;
    riskPenalty: number;
    reasonChip: string;
    ghostingRiskScore: number;
  };

  const allCards: ActionCard[] = [];
  const companyCount = new Map<string, number>();

  for (const candidate of candidates) {
    const candOutcomes = candidateOutcomeMap.get(candidate.id) ?? [];
    const touchCount = candOutcomes.length;
    const lastOutcomeDate = candOutcomes[0]?.createdAt ?? null;

    const firstContact = candOutcomes.length > 0
      ? candOutcomes[candOutcomes.length - 1]?.createdAt
      : null;

    const daysSinceFirstContact = firstContact
      ? (Date.now() - firstContact.getTime()) / (1000 * 60 * 60 * 24)
      : null;

    const replyProb = candidate.responseProbability ?? candidate.outreachPriority * 0.7;
    const interestProb = candidate.activationScore != null ? candidate.activationScore / 100 : candidate.outreachPriority * 0.5;
    const placementProb = candidate.placementEnergy > 0 ? Math.min(candidate.placementEnergy / 100, 1) : candidate.outreachPriority * 0.4;

    const scores: CandidateScores = {
      replyProb: Math.min(replyProb, 1),
      interestProb: Math.min(interestProb, 1),
      placementProb: Math.min(placementProb, 1),
      ghostingRiskScore: candidate.ghostingRiskScore ?? 0,
      contactability: candidate.contactability,
      outreachPriority: candidate.outreachPriority,
      state: candidate.state,
      lastOutreach: candidate.lastOutreach ?? lastOutcomeDate,
      feedStatus: candidate.feedStatus,
      fullName: candidate.fullName,
      username: candidate.username,
      role: candidate.role,
      company: null,
      avatarUrl: candidate.avatarUrl,
      notes: candidate.notes,
      bestChannel: candidate.bestChannel,
      daysSinceFirstContact,
      touchCount,
    };

    const hasBeenContacted = touchCount > 0;
    const hasReplied = candOutcomes.some((o) =>
      ["replied", "interested", "call_booked", "booked"].includes(o.outcomeType)
    );
    const hasObjection = candOutcomes.some((o) =>
      ["not_now", "wrong_timing", "comp_mismatch", "process_too_slow"].includes(o.outcomeType)
    );
    const isLateStage = candOutcomes.some((o) =>
      ["call_booked", "booked", "interested"].includes(o.outcomeType)
    );

    const relevantActions: ActionType[] = [];
    if (!hasBeenContacted) {
      relevantActions.push("first_touch");
    } else if (hasObjection) {
      relevantActions.push("address_objection");
    } else if (isLateStage) {
      relevantActions.push("push_to_close");
    } else if (hasReplied) {
      relevantActions.push("re_engage");
    } else {
      relevantActions.push("follow_up");
    }

    for (const actionType of relevantActions) {
      const result = computeActionEV(scores, actionType);
      if (result === null) continue;

      const company = (candidate as Record<string, unknown>)["company"] as string | null ?? null;
      const companyKey = company ?? `candidate_${candidate.id}`;
      const existingCount = companyCount.get(companyKey) ?? 0;
      if (existingCount >= 2) continue;

      allCards.push({
        candidateId: candidate.id,
        candidateName: candidate.fullName ?? candidate.username,
        avatarUrl: candidate.avatarUrl,
        role: candidate.role,
        company,
        actionType,
        actionLabel: ACTION_TYPE_LABELS[actionType],
        actionColor: ACTION_BADGE_COLORS[actionType],
        channel: result.channel,
        ev: result.ev,
        successProb: result.successProb,
        placementValue: result.placementValue,
        frictionCost: result.frictionCost,
        riskPenalty: result.riskPenalty,
        reasonChip: result.reasonChip,
        ghostingRiskScore: candidate.ghostingRiskScore ?? 0,
      });

      companyCount.set(companyKey, existingCount + 1);
    }
  }

  allCards.sort((a, b) => b.ev - a.ev);
  const topCards = allCards.slice(0, 7);

  const now = new Date();
  const nbaEventInserts = topCards.map((card) => ({
    candidateId: card.candidateId,
    actionType: card.actionType,
    actionEv: card.ev,
    recommendedAt: now,
    actedOn: null,
    skipReason: null,
    outcomeReference: null,
  }));

  if (nbaEventInserts.length > 0) {
    await db.insert(nbaEventsTable).values(nbaEventInserts);
  }

  const actionCounts: Record<string, number> = {};
  for (const card of topCards) {
    actionCounts[card.actionType] = (actionCounts[card.actionType] ?? 0) + 1;
  }

  const summaryParts: string[] = [];
  if (actionCounts["first_touch"]) summaryParts.push(`${actionCounts["first_touch"]} first touch${actionCounts["first_touch"] > 1 ? "es" : ""}`);
  if (actionCounts["follow_up"]) summaryParts.push(`${actionCounts["follow_up"]} follow-up${actionCounts["follow_up"] > 1 ? "s" : ""}`);
  if (actionCounts["re_engage"]) summaryParts.push(`${actionCounts["re_engage"]} re-engagement${actionCounts["re_engage"] > 1 ? "s" : ""}`);
  if (actionCounts["address_objection"]) summaryParts.push(`${actionCounts["address_objection"]} objection${actionCounts["address_objection"] > 1 ? "s" : ""} to address`);
  if (actionCounts["push_to_close"]) summaryParts.push(`${actionCounts["push_to_close"]} close${actionCounts["push_to_close"] > 1 ? "s" : ""} to push`);

  const summaryText = summaryParts.length > 0
    ? `Today's top ${topCards.length} actions across ${candidates.length} active candidates. Estimated impact: ${summaryParts.join(", ")}.`
    : null;

  const nextFollowUpDays = allCards.length === 0 ? null : (() => {
    const futureCards = allCards.filter((c) => c.ev > 0);
    return futureCards.length > 0 ? 2 : null;
  })();

  res.json({
    actions: topCards,
    summary: summaryText,
    totalActiveCandidates: candidates.length,
    nextFollowUpDays,
    isEmpty: topCards.length === 0,
  });
});

router.post("/decision-feed/act", async (req, res) => {
  const { candidateId, actionType, nbaEventId, outcome } = req.body as {
    candidateId: number;
    actionType: string;
    nbaEventId?: number;
    outcome?: string;
  };

  if (!candidateId || !actionType) {
    res.status(400).json({ error: "candidateId and actionType required" });
    return;
  }

  if (actionType === "first_touch" || actionType === "follow_up") {
    const now = new Date();
    const day3 = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const day10 = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
    const day17 = new Date(now.getTime() + 17 * 24 * 60 * 60 * 1000);

    await db.insert(contactScheduleTable).values([
      { candidateId, actionType: "follow_up", scheduledFor: day3, channel: "email" },
      { candidateId, actionType: "follow_up", scheduledFor: day10, channel: "linkedin" },
      { candidateId, actionType: "follow_up", scheduledFor: day17, channel: "email" },
    ]);

    await db.update(candidatesTable)
      .set({ lastOutreach: now })
      .where(eq(candidatesTable.id, candidateId));
  }

  if (nbaEventId) {
    await db.update(nbaEventsTable)
      .set({ actedOn: true, outcomeReference: outcome ?? null })
      .where(eq(nbaEventsTable.id, nbaEventId));
  }

  res.json({ ok: true });
});

router.post("/decision-feed/skip", async (req, res) => {
  const { nbaEventId, skipReason } = req.body as {
    nbaEventId: number;
    skipReason?: string;
  };

  if (!nbaEventId) {
    res.status(400).json({ error: "nbaEventId required" });
    return;
  }

  await db.update(nbaEventsTable)
    .set({ actedOn: false, skipReason: skipReason ?? null })
    .where(eq(nbaEventsTable.id, nbaEventId));

  res.json({ ok: true });
});

export default router;
