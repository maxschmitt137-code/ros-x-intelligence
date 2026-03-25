/**
 * Behavioral Intelligence Engine
 * Computes phase, drift, friction, and response probability from candidate signals.
 * All functions are deterministic and operate on the candidate record + outcomes history.
 */

export type Phase = "Stable" | "Friction" | "Curiosity" | "Exploration" | "Switching";
export type FrictionLabel = "Low" | "Medium" | "High";

interface CandidateSignals {
  candidateType: string;
  state: string;
  switchProbability: number;
  alphaScore: number;
  contactability: number;
  role: string | null | undefined;
  stack: string[];
  switchReason: string | null | undefined;
  repoLanguages: string[] | null | undefined;
  positiveSignals: string[] | null | undefined;
  redFlagCount: number | null | undefined;
  location: string | null | undefined;
  qualificationScore: number | null | undefined;
  evidenceCount: number | null | undefined;
  createdAt: Date;
  updatedAt: Date;
}

interface OutcomeSignals {
  outcomeType: string;
  createdAt: Date;
  hookUsed?: string | null;
  channel?: string | null;
}

/**
 * Predict the candidate's pre-conversion phase.
 * Inferred from type, state, switch probability, signals, and behavior patterns.
 */
export function predictPhase(candidate: CandidateSignals): Phase {
  const { candidateType, state, switchProbability, switchReason, positiveSignals } = candidate;

  if (state === "SWITCHING" || state === "URGENT") return "Switching";

  const hasExplorationSignal =
    switchReason?.toLowerCase().includes("explor") ||
    switchReason?.toLowerCase().includes("opportun") ||
    positiveSignals?.some(s => s.toLowerCase().includes("open") || s.toLowerCase().includes("explor")) ||
    candidateType === "Active Hunter" ||
    candidateType === "Upskilling Switcher";

  if (hasExplorationSignal && switchProbability >= 0.55) return "Exploration";

  const hasCuriositySignal =
    candidateType === "Passive Builder" ||
    candidateType === "Dark Talent" ||
    (switchProbability >= 0.35 && switchProbability < 0.6) ||
    positiveSignals?.some(s => s.toLowerCase().includes("curio") || s.toLowerCase().includes("grow"));

  if (hasCuriositySignal) return "Curiosity";

  const hasFrictionSignal =
    candidateType === "Security First" ||
    candidateType === "Prestige Seeker" ||
    (state === "OPENING" && switchProbability < 0.5) ||
    switchReason?.toLowerCase().includes("stable") ||
    switchReason?.toLowerCase().includes("secure");

  if (hasFrictionSignal) return "Friction";

  return "Stable";
}

/**
 * Compute behavioral drift score (0–100).
 * Measures how much the candidate appears to be changing / evolving.
 * Higher = actively changing, lower = static.
 */
export function computeDriftScore(candidate: CandidateSignals): number {
  let score = 0;

  const { candidateType, state, switchProbability, stack, repoLanguages, positiveSignals, switchReason, updatedAt, createdAt } = candidate;

  // Base from switch probability (0-30 pts)
  score += switchProbability * 30;

  // State signals (0-20 pts)
  if (state === "URGENT") score += 20;
  else if (state === "SWITCHING") score += 16;
  else if (state === "OPENING") score += 10;
  else score += 2;

  // Candidate type drift signal (0-20 pts)
  const driftTypes: Record<string, number> = {
    "Active Hunter": 18,
    "Upskilling Switcher": 20,
    "Passive Builder": 14,
    "Dark Talent": 12,
    "Freelance Contractor": 10,
    "Prestige Seeker": 8,
    "Security First": 2,
  };
  score += driftTypes[candidateType] ?? 10;

  // Language diversity in repos (0-15 pts)
  const langCount = repoLanguages?.length ?? 0;
  if (langCount >= 4) score += 15;
  else if (langCount >= 2) score += 8;
  else if (langCount >= 1) score += 3;

  // Positive signals about learning/growth (0-10 pts)
  const growthKeywords = ["new language", "new framework", "learning", "exploring", "switching", "building", "open source"];
  const growthSignals = positiveSignals?.filter(s => growthKeywords.some(k => s.toLowerCase().includes(k)));
  score += Math.min((growthSignals?.length ?? 0) * 4, 10);

  // Switch reason keywords (0-5 pts)
  if (switchReason?.toLowerCase().includes("learn") || switchReason?.toLowerCase().includes("grow") || switchReason?.toLowerCase().includes("new")) {
    score += 5;
  }

  return Math.min(Math.round(score), 100);
}

/**
 * Compute friction score (0–100) and label.
 * Higher = harder to place even if they match.
 */
export function computeFrictionScore(candidate: CandidateSignals): { score: number; label: FrictionLabel } {
  let friction = 0;

  const { candidateType, state, switchProbability, alphaScore, contactability, location, redFlagCount, qualificationScore } = candidate;

  // Low switch probability = high friction (0-30 pts)
  friction += (1 - switchProbability) * 30;

  // State inertia (0-20 pts)
  if (state === "STABLE") friction += 20;
  else if (state === "OPENING") friction += 10;
  else if (state === "SWITCHING") friction += 2;
  else friction += 0;

  // Candidate type friction (0-20 pts)
  const frictionByType: Record<string, number> = {
    "Security First": 18,
    "Prestige Seeker": 14,
    "Passive Builder": 12,
    "Dark Talent": 10,
    "Freelance Contractor": 8,
    "Upskilling Switcher": 6,
    "Active Hunter": 2,
  };
  friction += frictionByType[candidateType] ?? 10;

  // Location-based friction (0-10 pts)
  const restrictiveLocations = ["berlin", "munich", "zürich", "london", "new york", "san francisco"];
  const hasRestrictiveLocation = restrictiveLocations.some(loc => location?.toLowerCase().includes(loc));
  if (!location) friction += 3;
  else if (hasRestrictiveLocation) friction += 5;

  // Low contactability = high friction (0-10 pts)
  friction += (1 - contactability) * 10;

  // Red flags add friction (0-10 pts)
  friction += Math.min((redFlagCount ?? 0) * 5, 10);

  const score = Math.min(Math.round(friction), 100);
  const label: FrictionLabel = score >= 60 ? "High" : score >= 35 ? "Medium" : "Low";

  return { score, label };
}

/**
 * Compute response probability (0–1).
 * Estimates likelihood the candidate will reply to outreach.
 */
export function computeResponseProbability(
  candidate: CandidateSignals,
  phase: Phase,
  outcomes: OutcomeSignals[]
): number {
  let prob = 0.3; // base

  // Phase boost
  const phaseBoost: Record<Phase, number> = {
    Switching: 0.35,
    Exploration: 0.25,
    Curiosity: 0.15,
    Friction: -0.05,
    Stable: -0.10,
  };
  prob += phaseBoost[phase];

  // Contactability
  prob += (candidate.contactability - 0.5) * 0.2;

  // Historical outcomes
  const positiveOutcomes = outcomes.filter(o =>
    ["replied", "interested", "call_booked", "booked", "placed"].includes(o.outcomeType)
  );
  const negativeOutcomes = outcomes.filter(o =>
    ["no_reply", "rejected_by_candidate"].includes(o.outcomeType)
  );

  if (outcomes.length > 0) {
    const replyRate = positiveOutcomes.length / outcomes.length;
    prob = prob * 0.6 + replyRate * 0.4;
  }

  // State boost
  if (candidate.state === "SWITCHING" || candidate.state === "URGENT") prob += 0.15;
  else if (candidate.state === "OPENING") prob += 0.05;

  // Penalize no-reply history
  if (negativeOutcomes.length > 2) prob -= 0.1;

  return Math.min(Math.max(Math.round(prob * 100) / 100, 0.02), 0.98);
}

/**
 * Compute the upgraded feed ranking score.
 * Incorporates phase, drift, inverse friction, response probability, and existing scores.
 */
export function computeBehavioralRankScore(
  candidate: {
    qualificationScore?: number | null;
    outreachPriority: number;
    priorityScore?: number | null;
    placementEnergy: number;
  },
  phase: Phase,
  driftScore: number,
  frictionScore: number,
  responseProbability: number
): number {
  const baseScore = candidate.priorityScore ?? (candidate.qualificationScore ?? 50) / 100;

  const phaseWeight: Record<Phase, number> = {
    Switching: 1.0,
    Exploration: 0.85,
    Curiosity: 0.70,
    Friction: 0.40,
    Stable: 0.25,
  };

  const phaseMultiplier = phaseWeight[phase];
  const driftNorm = driftScore / 100;
  const frictionInverse = 1 - (frictionScore / 100);

  const behavioralBoost =
    (phaseMultiplier * 0.35) +
    (driftNorm * 0.20) +
    (frictionInverse * 0.20) +
    (responseProbability * 0.25);

  return Math.min(Math.round((baseScore * 0.5 + behavioralBoost * 0.5) * 100) / 100, 1);
}

export const FEED_RANKING_FORMULA =
  "score = 0.5 × baseScore + 0.5 × (phase×0.35 + drift×0.20 + (1−friction)×0.20 + responseProbability×0.25)";
