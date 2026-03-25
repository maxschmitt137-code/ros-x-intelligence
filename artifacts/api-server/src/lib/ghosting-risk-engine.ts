/**
 * Ghosting Risk Engine v1
 * Formula-based signal detection and composite risk scoring for active pipeline candidates.
 * Computes a 0–100 ghosting_risk_score from 9 signal families.
 */

export type GhostingSignalType =
  | "response_delay_drift"
  | "stage_slowdown"
  | "repeated_reschedules"
  | "shorter_replies"
  | "comp_mismatch_signal"
  | "process_length_breach"
  | "competitor_heat"
  | "no_urgency_signal"
  | "silence_after_positive"
  | "behavior_complexity";

export interface DetectedSignal {
  signalType: GhostingSignalType;
  signalValue: number;
  context: Record<string, unknown>;
}

export interface GhostingRiskResult {
  score: number;
  level: "LOW" | "ELEVATED" | "HIGH";
  signals: DetectedSignal[];
  topSignals: DetectedSignal[];
}

const SIGNAL_WEIGHTS: Record<GhostingSignalType, number> = {
  response_delay_drift:   18,
  stage_slowdown:         12,
  repeated_reschedules:   20,
  shorter_replies:        12,
  comp_mismatch_signal:   16,
  process_length_breach:  14,
  competitor_heat:        10,
  no_urgency_signal:       8,
  silence_after_positive: 22,
  behavior_complexity:    15,
};

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

interface CandidateContext {
  createdAt: Date;
  state: string;
  switchReason?: string | null;
  notes?: string | null;
}

interface OutcomeContext {
  outcomeType: string;
  notes?: string | null;
  createdAt: Date;
}

interface EventContext {
  eventType: string;
  metadata?: Record<string, unknown> | null;
  createdAt: Date;
  fromStatus?: string | null;
  toStatus?: string | null;
}

interface MessageContext {
  direction: "inbound" | "outbound";
  wordCount?: number;
  createdAt: Date;
  content?: string | null;
}

export interface CandidateActivityHistory {
  candidate: CandidateContext;
  outcomes: OutcomeContext[];
  events: EventContext[];
  messages: MessageContext[];
}

function detectResponseDelayDrift(history: CandidateActivityHistory): DetectedSignal | null {
  const inbound = history.messages.filter((m) => m.direction === "inbound").sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const outbound = history.messages.filter((m) => m.direction === "outbound").sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  if (inbound.length < 2 || outbound.length < 2) return null;

  const delays: number[] = [];
  for (const inMsg of inbound) {
    const precedingOut = outbound.filter((o) => o.createdAt < inMsg.createdAt).pop();
    if (precedingOut) {
      delays.push(inMsg.createdAt.getTime() - precedingOut.createdAt.getTime());
    }
  }

  if (delays.length < 2) return null;

  let increasing = 0;
  for (let i = 1; i < delays.length; i++) {
    if ((delays[i] ?? 0) > (delays[i - 1] ?? 0) * 1.25) increasing++;
  }

  const driftRatio = increasing / (delays.length - 1);
  if (driftRatio < 0.5) return null;

  const lastDelay = delays[delays.length - 1] ?? 0;
  const firstDelay = delays[0] ?? 1;
  const delayMultiplier = lastDelay / Math.max(firstDelay, 1);

  return {
    signalType: "response_delay_drift",
    signalValue: clamp(driftRatio * Math.min(delayMultiplier / 5, 1)),
    context: {
      driftRatio: Math.round(driftRatio * 100),
      delayMultiplier: Math.round(delayMultiplier * 10) / 10,
      lastDelayHours: Math.round(lastDelay / 3600000),
      messageCount: inbound.length,
    },
  };
}

function detectStageSlow(history: CandidateActivityHistory): DetectedSignal | null {
  const stageEvents = history.events
    .filter((e) => e.eventType === "state_changed")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  if (stageEvents.length < 2) return null;

  const gaps: number[] = [];
  for (let i = 1; i < stageEvents.length; i++) {
    gaps.push((stageEvents[i]!.createdAt.getTime() - stageEvents[i - 1]!.createdAt.getTime()) / 86400000);
  }

  const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const lastGap = gaps[gaps.length - 1] ?? 0;

  if (gaps.length < 2 || lastGap <= avgGap * 1.5) return null;

  const ratio = lastGap / Math.max(avgGap, 1);
  return {
    signalType: "stage_slowdown",
    signalValue: clamp((ratio - 1) / 4),
    context: {
      lastGapDays: Math.round(lastGap),
      avgGapDays: Math.round(avgGap),
      ratio: Math.round(ratio * 10) / 10,
    },
  };
}

function detectRepeatedReschedules(history: CandidateActivityHistory): DetectedSignal | null {
  const reschedules = history.events.filter(
    (e) => e.eventType === "outcome_logged" &&
      (e.metadata as Record<string, unknown> | null)?.outcomeType === "reschedule"
  );

  const outcomeReschedules = history.outcomes.filter((o) => o.outcomeType === "reschedule" || o.notes?.toLowerCase().includes("reschedul")).length;

  const total = reschedules.length + outcomeReschedules;
  if (total < 2) return null;

  return {
    signalType: "repeated_reschedules",
    signalValue: clamp(total / 4),
    context: { rescheduleCount: total },
  };
}

function detectShorterReplies(history: CandidateActivityHistory): DetectedSignal | null {
  const inbound = history.messages
    .filter((m) => m.direction === "inbound" && m.wordCount != null)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  if (inbound.length < 3) return null;

  const wordCounts = inbound.map((m) => m.wordCount ?? 0);
  const first = wordCounts.slice(0, Math.ceil(wordCounts.length / 2));
  const second = wordCounts.slice(Math.ceil(wordCounts.length / 2));

  const avgFirst = first.reduce((a, b) => a + b, 0) / first.length;
  const avgSecond = second.reduce((a, b) => a + b, 0) / second.length;

  if (avgFirst < 5 || avgSecond >= avgFirst * 0.7) return null;

  const dropRatio = 1 - avgSecond / avgFirst;
  return {
    signalType: "shorter_replies",
    signalValue: clamp(dropRatio),
    context: {
      avgWordCountEarly: Math.round(avgFirst),
      avgWordCountLate: Math.round(avgSecond),
      dropPercent: Math.round(dropRatio * 100),
    },
  };
}

function detectCompMismatch(history: CandidateActivityHistory): DetectedSignal | null {
  const compOutcomes = history.outcomes.filter((o) => o.outcomeType === "comp_mismatch");
  const notes = [
    history.candidate.notes ?? "",
    ...history.outcomes.map((o) => o.notes ?? ""),
  ].join(" ").toLowerCase();

  const hasCompMention =
    notes.includes("comp") || notes.includes("salary") || notes.includes("compensation") || notes.includes("pay");

  const compMismatchCount = compOutcomes.length;
  if (compMismatchCount === 0 && !hasCompMention) return null;

  const value = compMismatchCount > 0 ? 1.0 : 0.4;
  return {
    signalType: "comp_mismatch_signal",
    signalValue: value,
    context: {
      compMismatchOutcomes: compMismatchCount,
      hasCompMentionInNotes: hasCompMention,
    },
  };
}

function detectProcessLengthBreach(history: CandidateActivityHistory): DetectedSignal | null {
  const BREACH_DAYS = 28;
  const createdAt = history.candidate.createdAt;
  const daysSinceCreated = (Date.now() - createdAt.getTime()) / 86400000;

  const isActive =
    history.candidate.state !== "STABLE" ||
    history.events.some((e) => e.eventType === "promoted" || e.eventType === "outcome_logged");

  if (!isActive || daysSinceCreated < BREACH_DAYS) return null;

  const hasOffer = history.outcomes.some((o) => o.outcomeType === "placed" || o.outcomeType === "booked" || o.outcomeType === "call_booked");
  if (hasOffer) return null;

  const excessDays = daysSinceCreated - BREACH_DAYS;
  return {
    signalType: "process_length_breach",
    signalValue: clamp(excessDays / 28),
    context: {
      daysSinceCreated: Math.round(daysSinceCreated),
      excessDays: Math.round(excessDays),
    },
  };
}

function detectCompetitorHeat(history: CandidateActivityHistory): DetectedSignal | null {
  const allText = [
    history.candidate.notes ?? "",
    history.candidate.switchReason ?? "",
    ...history.outcomes.map((o) => o.notes ?? ""),
  ].join(" ").toLowerCase();

  const competitorKeywords = ["competing offer", "counter offer", "counteroffer", "other offer", "another company", "rival", "competing"];
  const found = competitorKeywords.filter((kw) => allText.includes(kw));

  if (found.length === 0) return null;

  return {
    signalType: "competitor_heat",
    signalValue: clamp(found.length / 2),
    context: { matchedKeywords: found },
  };
}

function detectNoUrgencySignal(history: CandidateActivityHistory): DetectedSignal | null {
  const inboundContent = history.messages
    .filter((m) => m.direction === "inbound")
    .map((m) => (m.content ?? "").toLowerCase())
    .join(" ");

  if (inboundContent.length < 20) return null;

  const urgencyKeywords = ["next step", "next steps", "timeline", "decision", "when", "timing", "how long", "what's next", "whats next", "move forward"];
  const hasUrgency = urgencyKeywords.some((kw) => inboundContent.includes(kw));

  if (hasUrgency) return null;

  const messageCount = history.messages.filter((m) => m.direction === "inbound").length;
  if (messageCount < 2) return null;

  return {
    signalType: "no_urgency_signal",
    signalValue: clamp(0.4 + (messageCount >= 4 ? 0.4 : messageCount >= 3 ? 0.2 : 0)),
    context: { inboundMessageCount: messageCount, urgencyKeywordsFound: false },
  };
}

function detectSilenceAfterPositive(history: CandidateActivityHistory): DetectedSignal | null {
  const positiveOutcomes = ["interested", "replied", "booked", "call_booked"];
  const sortedOutcomes = [...history.outcomes].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const lastPositive = sortedOutcomes.find((o) => positiveOutcomes.includes(o.outcomeType));
  if (!lastPositive) return null;

  const daysSincePositive = (Date.now() - lastPositive.createdAt.getTime()) / 86400000;
  if (daysSincePositive < 5) return null;

  const anyActivityAfter = history.messages.some((m) => m.createdAt > lastPositive.createdAt) ||
    history.events.some((e) => e.createdAt > lastPositive.createdAt && e.eventType !== "outcome_logged");

  if (anyActivityAfter) return null;

  return {
    signalType: "silence_after_positive",
    signalValue: clamp(Math.min(daysSincePositive / 21, 1)),
    context: {
      lastPositiveOutcome: lastPositive.outcomeType,
      daysSilent: Math.round(daysSincePositive),
    },
  };
}

/**
 * Behavior Complexity (Permutation Entropy–based).
 * PE > 0.75 from message-length series = elevated ghosting risk from unpredictable behavior.
 * Backwards-compatible: returns null if insufficient data.
 */
function detectBehaviorComplexity(history: CandidateActivityHistory, permutationEntropyScore?: number | null): DetectedSignal | null {
  if (permutationEntropyScore == null) return null;
  if (permutationEntropyScore < 0.75) return null;

  return {
    signalType: "behavior_complexity",
    signalValue: clamp((permutationEntropyScore - 0.75) / 0.25),
    context: {
      permutationEntropy: Math.round(permutationEntropyScore * 100) / 100,
      threshold: 0.75,
      interpretation: "High behavioral complexity indicates chaotic engagement — elevated ghosting probability",
    },
  };
}

export function detectGhostingSignals(history: CandidateActivityHistory, permutationEntropyScore?: number | null): DetectedSignal[] {
  const detectors = [
    detectResponseDelayDrift,
    detectStageSlow,
    detectRepeatedReschedules,
    detectShorterReplies,
    detectCompMismatch,
    detectProcessLengthBreach,
    detectCompetitorHeat,
    detectNoUrgencySignal,
    detectSilenceAfterPositive,
  ];

  const signals: DetectedSignal[] = [];
  for (const detector of detectors) {
    const result = detector(history);
    if (result != null) signals.push(result);
  }

  const complexitySignal = detectBehaviorComplexity(history, permutationEntropyScore);
  if (complexitySignal != null) signals.push(complexitySignal);

  return signals;
}

export function calculateGhostingRisk(signals: DetectedSignal[]): GhostingRiskResult {
  if (signals.length === 0) {
    return { score: 0, level: "LOW", signals: [], topSignals: [] };
  }

  const maxPossible = Object.values(SIGNAL_WEIGHTS).reduce((a, b) => a + b, 0);
  let weightedScore = 0;

  for (const signal of signals) {
    const weight = SIGNAL_WEIGHTS[signal.signalType] ?? 10;
    weightedScore += weight * clamp(signal.signalValue);
  }

  const rawScore = (weightedScore / maxPossible) * 100;
  const score = Math.min(Math.round(rawScore), 100);

  const level: "LOW" | "ELEVATED" | "HIGH" =
    score >= 70 ? "HIGH" :
    score >= 40 ? "ELEVATED" :
    "LOW";

  const topSignals = [...signals]
    .sort((a, b) => {
      const wa = SIGNAL_WEIGHTS[a.signalType] ?? 0;
      const wb = SIGNAL_WEIGHTS[b.signalType] ?? 0;
      return (wb * b.signalValue) - (wa * a.signalValue);
    })
    .slice(0, 2);

  return { score, level, signals, topSignals };
}

export function getInterventionRecommendation(signalType: GhostingSignalType): string {
  const recommendations: Record<GhostingSignalType, string> = {
    response_delay_drift: "Adjust your follow-up cadence — give more breathing room between messages",
    stage_slowdown: "Check internal velocity — is there a hiring manager delay holding things up?",
    repeated_reschedules: "Send a lighter CTA — propose async video call or 15-min intro instead",
    shorter_replies: "Shift to a warmer channel (WhatsApp if available, phone call)",
    comp_mismatch_signal: "Address comp gap proactively in next message or validate the expectation",
    process_length_breach: "Request a firm decision timeline from the hiring manager",
    competitor_heat: "Accelerate the process — check if a competing offer is on the table",
    no_urgency_signal: "Try a direct question about their decision timeline in next touch",
    silence_after_positive: "Send a value-add message (not a follow-up ping), reference the conversation and offer something new",
    behavior_complexity: "Increase touch frequency with shorter, higher-value messages — chaotic patterns need more anchoring",
  };
  return recommendations[signalType] ?? "Review engagement and consider a new angle";
}

export function getSignalLabel(signalType: GhostingSignalType): string {
  const labels: Record<GhostingSignalType, string> = {
    behavior_complexity: "High Behavioral Complexity",
    response_delay_drift: "Reply Speed Dropping",
    stage_slowdown: "Pipeline Stage Stalling",
    repeated_reschedules: "Repeated Reschedules",
    shorter_replies: "Shorter Replies",
    comp_mismatch_signal: "Comp Mismatch",
    process_length_breach: "Process Too Long",
    competitor_heat: "Competitor Activity",
    no_urgency_signal: "No Urgency Signals",
    silence_after_positive: "Silent After Positive",
  };
  return labels[signalType] ?? signalType;
}

export function getSignalDescription(signal: DetectedSignal): string {
  const ctx = signal.context;
  switch (signal.signalType) {
    case "behavior_complexity":
      return `Permutation entropy of ${Math.round((ctx["permutationEntropy"] as number ?? 0) * 100)}% — well above the 75% complexity threshold. Pattern is erratic and statistically harder to model.`;
    case "response_delay_drift":
      return `Reply speed has slowed ${ctx["delayMultiplier"] ?? ""}× since first contact (last reply took ${ctx["lastDelayHours"] ?? "?"}h)`;
    case "stage_slowdown":
      return `Last pipeline stage took ${ctx["lastGapDays"] ?? "?"}d vs avg ${ctx["avgGapDays"] ?? "?"}d (${ctx["ratio"] ?? ""}× slower)`;
    case "repeated_reschedules":
      return `${ctx["rescheduleCount"] ?? 2} reschedules logged — candidate may be deprioritising`;
    case "shorter_replies":
      return `Reply length dropped ${ctx["dropPercent"] ?? "?"}% (from ~${ctx["avgWordCountEarly"] ?? "?"}w to ~${ctx["avgWordCountLate"] ?? "?"}w avg)`;
    case "comp_mismatch_signal":
      return ctx["compMismatchOutcomes"] ? "Comp mismatch outcome logged — gap not yet resolved" : "Comp expectations appear misaligned in notes";
    case "process_length_breach":
      return `Process is ${ctx["daysSinceCreated"] ?? "?"}d old with no offer stage (${ctx["excessDays"] ?? "?"}d past 28-day threshold)`;
    case "competitor_heat":
      return "Competing offer signals detected in conversation notes";
    case "no_urgency_signal":
      return `${ctx["inboundMessageCount"] ?? "?"}+ messages exchanged — candidate has not asked about next steps or timeline`;
    case "silence_after_positive":
      return `Went quiet ${ctx["daysSilent"] ?? "?"}d ago after a '${ctx["lastPositiveOutcome"] ?? "positive"}' interaction`;
    default:
      return "Risk signal detected";
  }
}
