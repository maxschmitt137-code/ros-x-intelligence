export type ActionType = "first_touch" | "follow_up" | "re_engage" | "address_objection" | "push_to_close";

export interface CandidateScores {
  replyProb: number;
  interestProb: number;
  placementProb: number;
  ghostingRiskScore: number;
  contactability: number;
  outreachPriority: number;
  state: string;
  lastOutreach: Date | null;
  feedStatus: string;
  fullName: string | null;
  username: string;
  role: string | null;
  company: string | null;
  avatarUrl: string | null;
  notes: string | null;
  bestChannel: string | null;
  daysSinceFirstContact: number | null;
  touchCount: number;
}

export interface ActionEV {
  ev: number;
  successProb: number;
  placementValue: number;
  frictionCost: number;
  riskPenalty: number;
  reasonChip: string;
  channel: string;
  actionType: ActionType;
}

const COOLDOWN_DAYS: Record<string, number> = {
  email: 3,
  linkedin: 7,
  whatsapp: 2,
  github: 3,
  twitter: 3,
};

const ACTION_CHANNEL_MAP: Record<ActionType, string> = {
  first_touch: "email",
  follow_up: "linkedin",
  re_engage: "email",
  address_objection: "email",
  push_to_close: "linkedin",
};

const ACTION_TYPE_LABELS: Record<ActionType, string> = {
  first_touch: "First Touch",
  follow_up: "Follow Up",
  re_engage: "Re-engage",
  address_objection: "Address Objection",
  push_to_close: "Push to Close",
};

export function resolveChannel(candidate: CandidateScores, actionType: ActionType): string {
  if (candidate.bestChannel) {
    const ch = candidate.bestChannel.toLowerCase();
    if (ch.includes("linkedin")) return "linkedin";
    if (ch.includes("github")) return "github";
    if (ch.includes("whatsapp")) return "whatsapp";
    if (ch.includes("twitter")) return "twitter";
  }
  return ACTION_CHANNEL_MAP[actionType];
}

export function isInCooldown(candidate: CandidateScores, channel: string): boolean {
  if (!candidate.lastOutreach) return false;
  const daysSince = (Date.now() - candidate.lastOutreach.getTime()) / (1000 * 60 * 60 * 24);
  const cooldown = COOLDOWN_DAYS[channel] ?? 3;
  return daysSince < cooldown;
}

export function computeActionEV(
  candidate: CandidateScores,
  actionType: ActionType,
): ActionEV | null {
  if (candidate.feedStatus !== "active") return null;
  if (candidate.notes?.toLowerCase().includes("do not contact")) return null;
  if (candidate.notes?.toLowerCase().includes("on hold")) return null;

  const channel = resolveChannel(candidate, actionType);

  if (isInCooldown(candidate, channel)) return null;

  const ghostingRisk = (candidate.ghostingRiskScore ?? 0) / 100;
  const isHighGhostingRisk = ghostingRisk > 0.6;

  if (isHighGhostingRisk && candidate.lastOutreach) {
    const daysSince = (Date.now() - candidate.lastOutreach.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSince < 14 && (actionType === "follow_up" || actionType === "push_to_close")) return null;
  }

  if (actionType === "follow_up") {
    const days = candidate.daysSinceFirstContact ?? 0;
    const touches = candidate.touchCount ?? 0;
    const validDay = days <= 3 || (days >= 10 && days <= 10) || (days >= 17 && days <= 17);
    if (touches >= 3 && days > 17) return null;
    if (!validDay && touches > 0) {
      const atDay3 = days >= 3 && days < 10;
      const atDay10 = days >= 10 && days < 17;
      const atDay17 = days >= 17 && days <= 20;
      if (!atDay3 && !atDay10 && !atDay17) return null;
    }
  }

  let successProb: number;
  switch (actionType) {
    case "first_touch":
      successProb = candidate.replyProb * 0.7 + candidate.contactability * 0.3;
      break;
    case "follow_up":
      successProb = candidate.replyProb * 0.5 + candidate.interestProb * 0.3 + 0.2;
      break;
    case "re_engage":
      successProb = candidate.interestProb * 0.6 + candidate.replyProb * 0.4;
      break;
    case "address_objection":
      successProb = candidate.interestProb * 0.8 + 0.2;
      break;
    case "push_to_close":
      successProb = candidate.placementProb * 0.9 + 0.1;
      break;
  }
  successProb = Math.min(Math.max(successProb, 0), 1);

  const stateMult = {
    URGENT: 1.0,
    SWITCHING: 0.85,
    OPENING: 0.55,
    STABLE: 0.25,
  }[candidate.state] ?? 0.35;

  const urgencyMult = 1 + (stateMult - 0.25);

  const baseFee = 8000 + candidate.outreachPriority * 15000;
  const placementValue = baseFee * urgencyMult;

  const daysSinceLast = candidate.lastOutreach
    ? (Date.now() - candidate.lastOutreach.getTime()) / (1000 * 60 * 60 * 24)
    : 30;
  const touchCount = candidate.touchCount ?? 0;
  const overContactPenalty = touchCount > 2 ? (touchCount - 2) * 0.08 : 0;
  const stalePenalty = daysSinceLast > 14 ? 0 : Math.max(0, (7 - daysSinceLast) / 7) * 0.15;
  const frictionCost = (overContactPenalty + stalePenalty) * placementValue;

  const riskPenalty = ghostingRisk * placementValue * 0.25;

  const ev = successProb * placementValue - frictionCost - riskPenalty;

  const reasonChip = buildReasonChip(candidate, actionType, daysSinceLast, touchCount);

  return {
    ev,
    successProb,
    placementValue,
    frictionCost,
    riskPenalty,
    reasonChip,
    channel,
    actionType,
  };
}

function buildReasonChip(
  candidate: CandidateScores,
  actionType: ActionType,
  daysSinceLast: number,
  touchCount: number,
): string {
  const parts: string[] = [];

  if (candidate.state === "URGENT") parts.push("urgent switch signal");
  else if (candidate.state === "SWITCHING") parts.push("switching phase");
  else if (candidate.state === "OPENING") parts.push("opening signal");

  if (actionType === "first_touch") parts.push("never contacted");
  else if (actionType === "follow_up") {
    if (daysSinceLast >= 3 && daysSinceLast < 10) parts.push(`day 3 follow-up window`);
    else if (daysSinceLast >= 10 && daysSinceLast < 17) parts.push(`day 10 follow-up window`);
    else if (daysSinceLast >= 17) parts.push(`day 17 follow-up window`);
    else parts.push(`${Math.round(daysSinceLast)} days since last contact`);
  } else if (actionType === "re_engage") {
    parts.push(`${Math.round(daysSinceLast)} days since last reply`);
  } else if (actionType === "address_objection") {
    parts.push("objection flagged in last message");
  } else if (actionType === "push_to_close") {
    parts.push("late-stage candidate, close window open");
  }

  if (touchCount === 0) parts.push("no previous touches");
  else if (touchCount > 0) parts.push(`${touchCount} prior touch${touchCount > 1 ? "es" : ""}`);

  return parts.slice(0, 3).join(" · ") || `${ACTION_TYPE_LABELS[actionType]} recommended`;
}

export { ACTION_TYPE_LABELS, COOLDOWN_DAYS };
