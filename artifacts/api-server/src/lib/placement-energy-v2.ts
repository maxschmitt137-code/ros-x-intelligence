import type { Candidate } from "@workspace/db/schema";

export const WEIGHT_CONFIG_VERSION = "v2.0";

export const PE_WEIGHTS = {
  replyProb: 0.25,
  interestProb: 0.35,
  placementProb: 0.40,
} as const;

export interface SignalResult {
  value: number;
  source: string;
}

export interface SignalFamily {
  activitySpike: SignalResult;
  stackOverlapDepth: SignalResult;
  careerTransitionSignal: SignalResult;
  salaryGapProxy: SignalResult;
  tenureWindow: SignalResult;
  contactability: SignalResult;
  companyHeat: SignalResult;
}

export interface LayerTopSignal {
  signal: string;
  label: string;
  value: number;
  positive: boolean;
}

export interface LayerBreakdown {
  prob: number;
  topSignals: LayerTopSignal[];
  dragSignal: LayerTopSignal | null;
}

export interface PELayeredScore {
  replyProb: number;
  interestProb: number;
  placementProb: number;
  peScore: number;
  layers: {
    reply: LayerBreakdown;
    interest: LayerBreakdown;
    placement: LayerBreakdown;
  };
  signalsSnapshot: SignalFamily;
}

export interface CompanySignals {
  recentLayoffs?: boolean;
  reorgSignal?: boolean;
  fundingIssues?: boolean;
  responseSpeedScore?: number;
  offerAcceptanceRate?: number;
  candidateDropoffRisk?: number;
}

function clamp01(v: number): number {
  return Math.min(Math.max(v, 0), 1);
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

const TRANSITION_TERMS = [
  "previously at",
  "open to work",
  "open to opportunities",
  "freelance",
  "exploring",
  "currently freelancing",
  "looking for",
  "seeking",
  "available for",
  "contractor",
];

function scanTransitionLanguage(text: string): number {
  if (!text) return 0;
  const lower = text.toLowerCase();
  let hits = 0;
  for (const term of TRANSITION_TERMS) {
    if (lower.includes(term)) hits++;
  }
  return clamp01(hits / 2);
}

export function extractSignals(
  candidate: Candidate,
  companySignals?: CompanySignals
): SignalFamily {
  const switchP = candidate.switchProbability ?? 0;
  const alpha = candidate.alphaScore ?? 0;
  const contact = candidate.contactability ?? 0;

  const activitySpikeRaw = clamp01(
    (candidate.githubMomentumSignal ?? 0) * 0.6 +
    switchP * 0.3 +
    (candidate.state === "URGENT" ? 0.1 : candidate.state === "SWITCHING" ? 0.07 : 0)
  );
  const activitySpike: SignalResult = {
    value: round2(activitySpikeRaw),
    source: "github_momentum + switch_probability",
  };

  const coreStack = candidate.repoLanguages ?? [];
  const profileStack = candidate.stack ?? [];
  const allStack = [...new Set([...coreStack, ...profileStack])];
  const hasCoreLanguages = coreStack.length > 0;
  const hasOnlyFrameworks = !hasCoreLanguages && profileStack.length > 0;
  const stackDepthRaw = hasCoreLanguages
    ? clamp01(Math.min(coreStack.length / 5, 1) * 0.7 + (alpha * 0.3))
    : hasOnlyFrameworks
    ? clamp01(allStack.length / 8 * 0.4)
    : 0;
  const stackOverlapDepth: SignalResult = {
    value: round2(stackDepthRaw),
    source: hasCoreLanguages ? "repo_languages_depth" : "profile_stack_surface",
  };

  const bioText = [
    candidate.switchReason ?? "",
    candidate.notes ?? "",
    candidate.role ?? "",
  ].join(" ");
  const careerTransitionRaw = clamp01(
    scanTransitionLanguage(bioText) * 0.7 +
    (candidate.state === "SWITCHING" || candidate.state === "URGENT" ? 0.3 : 0)
  );
  const careerTransitionSignal: SignalResult = {
    value: round2(careerTransitionRaw),
    source: "bio_text_scan + state",
  };

  const isFreelancer = candidate.candidateType === "Freelance Contractor";
  const alphaGap = isFreelancer ? clamp01(Math.max(0, 0.6 - alpha)) : 0;
  const salaryGapProxy: SignalResult = {
    value: round2(alphaGap),
    source: "freelance_alpha_gap_proxy",
  };

  const currentTenureMonths = (() => {
    const now = new Date();
    const created = new Date(candidate.createdAt);
    const months = (now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24 * 30);
    return months;
  })();
  const inTenureWindow = currentTenureMonths >= 22 && currentTenureMonths <= 38;
  const tenureWindowRaw = inTenureWindow ? 0.75 : currentTenureMonths > 38 ? 0.35 : 0.2;
  const tenureWindow: SignalResult = {
    value: round2(tenureWindowRaw),
    source: "tenure_months_in_switch_window",
  };

  const contactabilitySignal: SignalResult = {
    value: round2(contact),
    source: "contactability_score",
  };

  const companyHeatRaw = companySignals
    ? clamp01(
        (companySignals.recentLayoffs ? 0.5 : 0) +
        (companySignals.reorgSignal ? 0.3 : 0) +
        (companySignals.fundingIssues ? 0.4 : 0)
      )
    : 0;
  const companyHeat: SignalResult = {
    value: round2(companyHeatRaw),
    source: "company_truth_manual_tag",
  };

  return {
    activitySpike,
    stackOverlapDepth,
    careerTransitionSignal,
    salaryGapProxy,
    tenureWindow,
    contactability: contactabilitySignal,
    companyHeat,
  };
}

function computeReplyProb(signals: SignalFamily, candidate: Candidate): LayerBreakdown {
  const raw = clamp01(
    signals.contactability.value * 0.35 +
    signals.activitySpike.value * 0.30 +
    signals.careerTransitionSignal.value * 0.25 +
    (candidate.bestChannel ? 0.10 : 0.05)
  );
  const prob = Math.round(raw * 100);

  const contribs: Array<{ signal: string; label: string; value: number }> = [
    { signal: "contactability", label: "Contactability", value: signals.contactability.value },
    { signal: "activitySpike", label: "Activity Spike", value: signals.activitySpike.value },
    { signal: "careerTransitionSignal", label: "Career Transition Signal", value: signals.careerTransitionSignal.value },
    { signal: "channelFit", label: "Channel Fit", value: candidate.bestChannel ? 0.1 : 0.05 },
  ];
  contribs.sort((a, b) => b.value - a.value);

  const topSignals: LayerTopSignal[] = contribs.slice(0, 3).map(c => ({
    signal: c.signal,
    label: c.label,
    value: Math.round(c.value * 100),
    positive: c.value >= 0.4,
  }));
  const dragSignal = contribs.find(c => c.value < 0.3)
    ? { signal: contribs[contribs.length - 1]!.signal, label: contribs[contribs.length - 1]!.label, value: Math.round(contribs[contribs.length - 1]!.value * 100), positive: false }
    : null;

  return { prob, topSignals, dragSignal };
}

function computeInterestProb(
  signals: SignalFamily,
  candidate: Candidate,
  role?: PELayeredScoreInput["role"]
): LayerBreakdown {
  const roleMatchBonus = role
    ? (() => {
        const roleStack = role.mustHaveStack ?? [];
        if (roleStack.length === 0) return 0.5;
        const candidateStack = new Set([
          ...(candidate.stack ?? []).map(s => s.toLowerCase()),
          ...(candidate.repoLanguages ?? []).map(s => s.toLowerCase()),
        ]);
        const matched = roleStack.filter(s => candidateStack.has(s.toLowerCase())).length;
        return clamp01(matched / roleStack.length);
      })()
    : 0.5;

  const raw = clamp01(
    roleMatchBonus * 0.30 +
    signals.stackOverlapDepth.value * 0.25 +
    signals.tenureWindow.value * 0.20 +
    signals.salaryGapProxy.value * 0.15 +
    signals.companyHeat.value * 0.10
  );
  const prob = Math.round(raw * 100);

  const contribs: Array<{ signal: string; label: string; value: number }> = [
    { signal: "roleMatch", label: "Role Fit Depth", value: roleMatchBonus },
    { signal: "stackOverlapDepth", label: "Stack Depth Overlap", value: signals.stackOverlapDepth.value },
    { signal: "tenureWindow", label: "Tenure Switch Window", value: signals.tenureWindow.value },
    { signal: "salaryGapProxy", label: "Comp Gap Pressure", value: signals.salaryGapProxy.value },
    { signal: "companyHeat", label: "Company Instability", value: signals.companyHeat.value },
  ];
  contribs.sort((a, b) => b.value - a.value);

  const topSignals: LayerTopSignal[] = contribs.slice(0, 3).map(c => ({
    signal: c.signal,
    label: c.label,
    value: Math.round(c.value * 100),
    positive: c.value >= 0.4,
  }));
  const dragSignal = contribs.find(c => c.value < 0.3)
    ? { signal: contribs[contribs.length - 1]!.signal, label: contribs[contribs.length - 1]!.label, value: Math.round(contribs[contribs.length - 1]!.value * 100), positive: false }
    : null;

  return { prob, topSignals, dragSignal };
}

function computePlacementProb(
  signals: SignalFamily,
  candidate: Candidate,
  companySignals?: CompanySignals
): LayerBreakdown {
  const processSpeed = companySignals?.responseSpeedScore ?? 0.5;
  const offerAcceptanceRate = companySignals?.offerAcceptanceRate ?? 0.5;
  const dropoffRisk = companySignals?.candidateDropoffRisk ?? 0.3;
  const passiveness = candidate.state === "STABLE" ? 0.8 : candidate.state === "OPENING" ? 0.5 : candidate.state === "SWITCHING" ? 0.2 : 0.1;

  const raw = clamp01(
    processSpeed * 0.25 +
    offerAcceptanceRate * 0.25 +
    (1 - passiveness) * 0.25 +
    (1 - dropoffRisk) * 0.15 +
    signals.careerTransitionSignal.value * 0.10
  );
  const prob = Math.round(raw * 100);

  const contribs: Array<{ signal: string; label: string; value: number }> = [
    { signal: "processSpeed", label: "Company Process Speed", value: processSpeed },
    { signal: "offerAcceptanceRate", label: "Offer Acceptance Rate", value: offerAcceptanceRate },
    { signal: "candidatePassiveness", label: "Low Passiveness", value: 1 - passiveness },
    { signal: "dropoffRiskInv", label: "Low Dropoff Risk", value: 1 - dropoffRisk },
    { signal: "narrativeAlignment", label: "Narrative Alignment", value: signals.careerTransitionSignal.value },
  ];
  contribs.sort((a, b) => b.value - a.value);

  const topSignals: LayerTopSignal[] = contribs.slice(0, 3).map(c => ({
    signal: c.signal,
    label: c.label,
    value: Math.round(c.value * 100),
    positive: c.value >= 0.4,
  }));
  const dragSignal = contribs.find(c => c.value < 0.3)
    ? { signal: contribs[contribs.length - 1]!.signal, label: contribs[contribs.length - 1]!.label, value: Math.round(contribs[contribs.length - 1]!.value * 100), positive: false }
    : null;

  return { prob, topSignals, dragSignal };
}

export interface PELayeredScoreInput {
  candidate: Candidate;
  role?: {
    id?: number;
    mustHaveStack?: string[];
  };
  companySignals?: CompanySignals;
}

export function scoreCandidateLayers(input: PELayeredScoreInput): PELayeredScore {
  const { candidate, role, companySignals } = input;
  const signals = extractSignals(candidate, companySignals);

  const replyLayer = computeReplyProb(signals, candidate);
  const interestLayer = computeInterestProb(signals, candidate, role);
  const placementLayer = computePlacementProb(signals, candidate, companySignals);

  const peScore = Math.round(
    replyLayer.prob * PE_WEIGHTS.replyProb +
    interestLayer.prob * PE_WEIGHTS.interestProb +
    placementLayer.prob * PE_WEIGHTS.placementProb
  );

  return {
    replyProb: replyLayer.prob,
    interestProb: interestLayer.prob,
    placementProb: placementLayer.prob,
    peScore,
    layers: {
      reply: replyLayer,
      interest: interestLayer,
      placement: placementLayer,
    },
    signalsSnapshot: signals,
  };
}
