import type { Candidate, CompanyTruth } from "@workspace/db/schema";

export interface ScoringInput {
  candidate: Candidate;
  job?: {
    id: number;
    title: string;
    company: string;
    mustHaveStack?: string[];
    estimatedFee?: number;
    hookType?: string;
    channel?: string;
  };
  companyTruth?: CompanyTruth | null;
  hurstScore?: number | null;
  engagementTrending?: boolean;
}

export interface OpportunityScores {
  matchFitScore: number;
  timingReadinessScore: number;
  closeProbabilityScore: number;
  companyQualityScore: number;
  reachabilityScore: number;
  strategicValueScore: number;
  opportunityScore: number;
  estimatedFee: number;
  expectedValue: number;
  confidenceLevel: "low" | "medium" | "high";
  evidenceCount: number;
  missingSignals: string[];
  whyNow: string[];
  counterEvidence: string[];
  decisionSentence: string;
  recommendedAction: "send_message" | "book_call" | "warm_up" | "park" | "reanimate" | "pitch_job";
  hookType: string;
  channel: string;
}

const CONFIDENCE_ADJUSTMENTS: Record<string, number> = {
  low: 0.65,
  medium: 0.85,
  high: 1.0,
};

function clamp(v: number, min = 0, max = 1): number {
  return Math.min(Math.max(v, min), max);
}

function stateToTimingScore(state: string): number {
  switch (state) {
    case "URGENT": return 0.95;
    case "SWITCHING": return 0.80;
    case "OPENING": return 0.55;
    case "STABLE": return 0.25;
    default: return 0.3;
  }
}

function stackOverlap(candidateStack: string[], jobStack: string[]): number {
  if (!jobStack || jobStack.length === 0) return 0.6;
  if (!candidateStack || candidateStack.length === 0) return 0.1;
  const cSet = new Set(candidateStack.map((s) => s.toLowerCase()));
  const matched = jobStack.filter((s) => cSet.has(s.toLowerCase())).length;
  return clamp(matched / Math.max(jobStack.length, 1));
}

export function computeOpportunityScores(input: ScoringInput): OpportunityScores {
  const { candidate, job, companyTruth, hurstScore, engagementTrending } = input;

  const qualScore = clamp((candidate.qualificationScore ?? 50) / 100);
  const activationScore = clamp(candidate.activationScore ?? 0.5);
  const contactability = clamp(candidate.contactability ?? 0.5);
  const switchProbability = clamp(candidate.switchProbability ?? 0.4);
  const alphaScore = clamp(candidate.alphaScore ?? 0.5);

  const jobStack = job?.mustHaveStack ?? [];
  const stackMatch = stackOverlap(candidate.stack ?? [], jobStack);

  const matchFitScore = clamp(qualScore * 0.6 + stackMatch * 0.4);

  const timingReadinessScore = clamp(
    stateToTimingScore(candidate.state) * 0.6 +
    activationScore * 0.3 +
    switchProbability * 0.1
  );

  const companyQualityScore = companyTruth
    ? clamp(
        companyTruth.responseSpeedScore * 0.25 +
        companyTruth.offerAcceptanceScore * 0.25 +
        companyTruth.processQualityScore * 0.25 +
        companyTruth.roleClarityScore * 0.25 -
        companyTruth.candidateDropoffRisk * 0.2
      )
    : 0.5;

  const reachabilityScore = clamp(contactability * 0.7 + alphaScore * 0.3);

  const strategicValueScore = clamp(
    alphaScore * 0.5 +
    switchProbability * 0.3 +
    (candidate.candidateType === "Dark Talent" ? 0.1 : 0) +
    (candidate.candidateType === "Freelance Contractor" ? 0.05 : 0)
  );

  // Hurst Momentum modifier: H > 0.6 with positive trend = boost, H > 0.6 with negative trend = penalty
  // Backwards-compatible: no effect when hurstScore is null
  let hurstMomentumMod = 0;
  if (hurstScore != null && hurstScore > 0.6) {
    hurstMomentumMod = engagementTrending ? 0.05 : -0.05;
  }

  const closeProbabilityScore = clamp(
    matchFitScore * 0.4 +
    timingReadinessScore * 0.35 +
    reachabilityScore * 0.15 +
    companyQualityScore * 0.10 +
    hurstMomentumMod
  );

  const opportunityScore = clamp(
    matchFitScore * 0.28 +
    timingReadinessScore * 0.22 +
    closeProbabilityScore * 0.20 +
    companyQualityScore * 0.12 +
    reachabilityScore * 0.10 +
    strategicValueScore * 0.08
  );

  let evidenceCount = 0;
  const missingSignals: string[] = [];
  const whyNow: string[] = [];
  const counterEvidence: string[] = [];

  if ((candidate.qualificationScore ?? 0) > 0) evidenceCount++;
  else missingSignals.push("qualification_score");

  if ((candidate.activationScore ?? 0) > 0) evidenceCount++;
  else missingSignals.push("activation_score");

  if ((candidate.evidenceCount ?? 0) > 0) evidenceCount += Math.min(candidate.evidenceCount ?? 0, 3);

  if (candidate.state === "URGENT") {
    whyNow.push("Candidate is actively seeking — timing window is open");
    evidenceCount++;
  } else if (candidate.state === "SWITCHING") {
    whyNow.push("Candidate is in switching mode — window is narrowing");
  } else if (candidate.state === "OPENING") {
    whyNow.push("Candidate showing early movement signals");
  }

  if (timingReadinessScore > 0.7) {
    whyNow.push("High readiness score suggests immediate opportunity");
  }

  if (matchFitScore > 0.75 && jobStack.length > 0) {
    whyNow.push("Strong stack alignment with this role's requirements");
  }

  if (companyTruth) {
    if (companyTruth.responseSpeedScore > 0.7) {
      whyNow.push(`${companyTruth.company} is a fast responder — good conversion probability`);
    }
    if (companyTruth.candidateDropoffRisk > 0.6) {
      counterEvidence.push(`${companyTruth.company} has high candidate drop-off risk — process may deter candidate`);
    }
    if (companyTruth.offerAcceptanceScore < 0.4) {
      counterEvidence.push(`${companyTruth.company} has low offer acceptance rate — comp expectations may not align`);
    }
  }

  if (candidate.state === "STABLE") {
    counterEvidence.push("Candidate is currently stable — timing may not be right");
  }

  if (matchFitScore < 0.4 && jobStack.length > 0) {
    counterEvidence.push("Stack alignment is weak — candidate may not qualify for this role");
  }

  if ((candidate.redFlagCount ?? 0) > 0) {
    counterEvidence.push(`Candidate has ${candidate.redFlagCount} red flag(s) — review before pitching`);
  }

  let confidenceLevel: "low" | "medium" | "high";
  if (evidenceCount >= 5) confidenceLevel = "high";
  else if (evidenceCount >= 2) confidenceLevel = "medium";
  else confidenceLevel = "low";

  const estimatedFee = job?.estimatedFee ?? 15000;
  const confidenceAdj = CONFIDENCE_ADJUSTMENTS[confidenceLevel] ?? 0.65;
  const expectedValue = estimatedFee * closeProbabilityScore * confidenceAdj;

  let decisionSentence: string;
  if (opportunityScore >= 0.7 && confidenceLevel !== "low") {
    decisionSentence = `High-value play: ${candidate.fullName ?? candidate.username} is a strong fit for ${job?.company ?? "this company"} with ${Math.round(opportunityScore * 100)}% opportunity score — contact now via ${candidate.bestChannel ?? "LinkedIn"}.`;
  } else if (opportunityScore >= 0.5) {
    decisionSentence = `Viable opportunity: ${candidate.fullName ?? candidate.username} shows ${Math.round(closeProbabilityScore * 100)}% close probability — warm up before pitching.`;
  } else if (timingReadinessScore > 0.7) {
    decisionSentence = `Timing is right but fit is weak — monitor ${candidate.fullName ?? candidate.username} and revisit with a better-matched role.`;
  } else {
    decisionSentence = `Low priority: ${candidate.fullName ?? candidate.username} is not in the right window for ${job?.company ?? "this company"} right now.`;
  }

  let recommendedAction: OpportunityScores["recommendedAction"];
  if (opportunityScore >= 0.75 && confidenceLevel === "high") {
    recommendedAction = "book_call";
  } else if (opportunityScore >= 0.6) {
    recommendedAction = "pitch_job";
  } else if (opportunityScore >= 0.45) {
    recommendedAction = "send_message";
  } else if (timingReadinessScore < 0.3) {
    recommendedAction = "park";
  } else {
    recommendedAction = "warm_up";
  }

  const hookType = job?.hookType ?? candidate.hookType ?? deriveHook(candidate, job?.company);
  const channel = job?.channel ?? candidate.bestChannel ?? "LinkedIn";

  return {
    matchFitScore: Math.round(matchFitScore * 100) / 100,
    timingReadinessScore: Math.round(timingReadinessScore * 100) / 100,
    closeProbabilityScore: Math.round(closeProbabilityScore * 100) / 100,
    companyQualityScore: Math.round(companyQualityScore * 100) / 100,
    reachabilityScore: Math.round(reachabilityScore * 100) / 100,
    strategicValueScore: Math.round(strategicValueScore * 100) / 100,
    opportunityScore: Math.round(opportunityScore * 100) / 100,
    estimatedFee,
    expectedValue: Math.round(expectedValue),
    confidenceLevel,
    evidenceCount,
    missingSignals,
    whyNow,
    counterEvidence,
    decisionSentence,
    recommendedAction,
    hookType,
    channel,
  };
}

function deriveHook(candidate: Candidate, company?: string): string {
  switch (candidate.candidateType) {
    case "Active Hunter": return "direct_job_pitch";
    case "Dark Talent": return "stealth_probe";
    case "Passive Builder": return "growth_angle";
    case "Freelance Contractor": return "comp_upgrade";
    case "Upskilling Switcher": return "timing_window";
    case "Prestige Seeker": return "market_insight";
    case "Security First": return "pain_point";
    default: return "direct_job_pitch";
  }
}

export interface ReengagementInput {
  candidate: Candidate;
  lastOutcomeType?: string | null;
  daysSinceLastOutreach?: number | null;
  newJobAvailable?: boolean;
  marketPressureHigh?: boolean;
}

export interface ReengagementSuggestion {
  shouldReengage: boolean;
  suggestedHook: string;
  suggestedChannel: string;
  triggerReason: string;
  urgencyLevel: "low" | "medium" | "high" | "critical";
  confidenceLevel: "low" | "medium" | "high";
}

export function computeReengagement(input: ReengagementInput): ReengagementSuggestion {
  const { candidate, lastOutcomeType, daysSinceLastOutreach, newJobAvailable, marketPressureHigh } = input;

  const isParkable = ["parked", "staged"].includes(candidate.feedStatus);
  const hadNoReply = lastOutcomeType === "no_reply";
  const hadNotNow = lastOutcomeType === "not_now";
  const hadWrongTiming = lastOutcomeType === "wrong_timing";

  let shouldReengage = false;
  let triggerReason = "";
  let urgencyLevel: ReengagementSuggestion["urgencyLevel"] = "low";
  let confidenceLevel: ReengagementSuggestion["confidenceLevel"] = "low";

  if (candidate.state === "URGENT" || candidate.state === "SWITCHING") {
    shouldReengage = true;
    triggerReason = "Candidate's timing window has improved since last contact";
    urgencyLevel = candidate.state === "URGENT" ? "critical" : "high";
    confidenceLevel = "high";
  } else if (newJobAvailable && (isParkable || hadNotNow || hadWrongTiming)) {
    shouldReengage = true;
    triggerReason = "A new matching role is available that wasn't open before";
    urgencyLevel = "high";
    confidenceLevel = "medium";
  } else if (hadNoReply && (daysSinceLastOutreach ?? 0) >= 21) {
    shouldReengage = true;
    triggerReason = "Sufficient time has passed since no-reply — try a different channel";
    urgencyLevel = "medium";
    confidenceLevel = "medium";
  } else if (hadNotNow && (daysSinceLastOutreach ?? 0) >= 60) {
    shouldReengage = true;
    triggerReason = "Not-now candidate has had 2 months to reconsider — timing may have shifted";
    urgencyLevel = "medium";
    confidenceLevel = "low";
  } else if (hadWrongTiming && (daysSinceLastOutreach ?? 0) >= 45) {
    shouldReengage = true;
    triggerReason = "Wrong-timing candidate — checking if window has opened";
    urgencyLevel = "medium";
    confidenceLevel = "medium";
  } else if (marketPressureHigh && isParkable) {
    shouldReengage = true;
    triggerReason = "Market conditions have tightened — candidate's leverage has shifted";
    urgencyLevel = "low";
    confidenceLevel = "low";
  }

  const hookByArchetype: Record<string, string> = {
    "Active Hunter": "direct_job_pitch",
    "Dark Talent": "stealth_probe",
    "Passive Builder": "growth_angle",
    "Freelance Contractor": "comp_upgrade",
    "Upskilling Switcher": "timing_window",
    "Prestige Seeker": "market_insight",
    "Security First": "pain_point",
  };

  const channelRotation: Record<string, string> = {
    "LinkedIn": "Email",
    "Email": "GitHub DM",
    "GitHub DM": "LinkedIn",
  };

  const suggestedHook = hookByArchetype[candidate.candidateType] ?? "direct_job_pitch";
  const currentChannel = candidate.bestChannel ?? "LinkedIn";
  const suggestedChannel = hadNoReply
    ? (channelRotation[currentChannel] ?? "Email")
    : currentChannel;

  return {
    shouldReengage,
    suggestedHook,
    suggestedChannel,
    triggerReason: triggerReason || "No strong trigger identified at this time",
    urgencyLevel,
    confidenceLevel,
  };
}
