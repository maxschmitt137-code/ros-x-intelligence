import { useState } from "react";
import { useParams, useLocation } from "wouter";
import { Layout } from "@/components/Layout";
import { MessageModal } from "@/components/MessageModal";
import { useGetCandidate, useGetCandidateTimeline } from "@workspace/api-client-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  User,
  MapPin,
  Zap,
  BrainCircuit,
  Activity,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Crosshair,
  Clock,
  Sparkles,
  Building2,
  TrendingUp,
  BarChart2,
  Target,
  CheckCircle2,
  Brain,
  Ghost,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  RefreshCw,
  MessageSquare,
  Heart,
  Award,
  Waves,
  FlaskConical,
} from "lucide-react";

type TabId = "overview" | "timeline" | "opportunities" | "outreach";

const TABS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "timeline", label: "Timeline" },
  { id: "opportunities", label: "Opportunities" },
  { id: "outreach", label: "Outreach" },
];

type GhostingSignalEntry = {
  id: number;
  signalType: string;
  signalValue: number;
  label: string;
  description: string;
  intervention: string;
  detectedAt: string;
};

type GhostingRiskData = {
  ghostingRiskScore: number | null;
  riskLevel: "LOW" | "ELEVATED" | "HIGH";
  signals: GhostingSignalEntry[];
};

function GhostingRiskPanel({ candidateId, score }: { candidateId: number; score?: number | null }) {
  const [expanded, setExpanded] = useState(false);

  const { data: riskData } = useQuery<GhostingRiskData>({
    queryKey: [`/api/candidates/${candidateId}/ghosting-signals`],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/candidates/${candidateId}/ghosting-signals`, { signal });
      if (!res.ok) throw new Error("Failed to fetch ghosting signals");
      return res.json();
    },
    enabled: !isNaN(candidateId),
  });

  const riskScore = riskData?.ghostingRiskScore ?? score;
  const riskLevel = riskData?.riskLevel ?? (
    (riskScore ?? 0) >= 70 ? "HIGH" : (riskScore ?? 0) >= 40 ? "ELEVATED" : "LOW"
  );
  const signals = riskData?.signals ?? [];

  if (riskScore == null) return null;

  const levelStyles = {
    HIGH: {
      container: "border-destructive/40 bg-destructive/5",
      badge: "bg-destructive/20 text-destructive border-destructive/40",
      icon: "text-destructive",
      bar: "bg-destructive",
    },
    ELEVATED: {
      container: "border-warning/40 bg-warning/5",
      badge: "bg-warning/20 text-warning border-warning/40",
      icon: "text-warning",
      bar: "bg-warning",
    },
    LOW: {
      container: "border-border/30 bg-card/20",
      badge: "bg-secondary text-muted-foreground border-border/50",
      icon: "text-muted-foreground",
      bar: "bg-muted-foreground/30",
    },
  };

  const style = levelStyles[riskLevel];

  return (
    <div className={clsx("glass-panel rounded-2xl p-6 space-y-4 border", style.container)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Ghost className={clsx("w-5 h-5", style.icon)} />
          <h2 className="text-sm font-mono uppercase tracking-wider text-white">Ghosting Risk</h2>
          <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold border tracking-widest", style.badge)}>
            {riskLevel}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className={clsx("text-2xl font-display font-bold", style.icon)}>{riskScore}</span>
          <span className="text-xs text-muted-foreground font-mono">/100</span>
        </div>
      </div>

      <div className="h-2 bg-secondary/50 rounded-full overflow-hidden">
        <div
          className={clsx("h-full rounded-full transition-all", style.bar)}
          style={{ width: `${riskScore}%` }}
        />
      </div>

      {signals.length > 0 && (
        <div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-white transition-colors"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {signals.length} signal{signals.length !== 1 ? "s" : ""} detected
          </button>

          {expanded && (
            <div className="mt-3 space-y-3">
              {signals.slice(0, 5).map((signal) => (
                <div key={signal.id} className="p-3 rounded-xl bg-secondary/20 border border-border/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={clsx("text-[10px] font-bold uppercase tracking-wide", style.icon)}>
                      {signal.label}
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      {Math.round(signal.signalValue * 100)}% strength
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{signal.description}</p>
                  <div className="flex items-start gap-1.5 text-xs text-primary/80">
                    <Lightbulb className="w-3 h-3 shrink-0 mt-0.5" />
                    <span className="italic">{signal.intervention}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {signals.length === 0 && riskScore >= 40 && (
        <p className="text-xs text-muted-foreground">Risk score elevated based on process age and activity patterns.</p>
      )}
    </div>
  );
}

type SignalIntelligenceData = {
  hurstScore: number | null;
  hurstLabel: string;
  permutationEntropy: number | null;
  complexityLabel: string;
  regime: "CHILL" | "BAL" | "GROW" | "AGGR" | null;
  predatorPreset: "turtle" | "shark" | "wolf" | "kraken" | null;
  regimeDescription: string | null;
  interpretation: string;
  dataPointCount: number;
  sufficientData: boolean;
};

const PREDATOR_ICONS: Record<string, string> = {
  turtle: "🐢",
  shark: "🦈",
  wolf: "🐺",
  kraken: "🦑",
};

const REGIME_STYLES: Record<string, { badge: string; description: string }> = {
  CHILL: { badge: "bg-slate-700 text-slate-300 border-slate-600", description: "Conserve energy" },
  BAL:   { badge: "bg-blue-500/20 text-blue-300 border-blue-500/40", description: "Steady cadence" },
  GROW:  { badge: "bg-warning/20 text-warning border-warning/40", description: "Accelerate" },
  AGGR:  { badge: "bg-destructive/20 text-destructive border-destructive/40", description: "Go aggressive" },
};

function HurstGauge({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  let zoneLabel: string;
  let zoneColor: string;

  if (value < 0.4) {
    zoneLabel = "Anti-persistent";
    zoneColor = "text-blue-400";
  } else if (value > 0.6) {
    zoneLabel = "Persistent";
    zoneColor = "text-success";
  } else {
    zoneLabel = "Random walk";
    zoneColor = "text-warning";
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Hurst Exponent (H)</span>
        <span className={clsx("font-mono font-bold", zoneColor)}>{pct}% · {zoneLabel}</span>
      </div>
      <div className="relative h-3 bg-secondary/50 rounded-full overflow-hidden">
        <div className="absolute inset-0 flex">
          <div className="h-full bg-blue-500/20 flex-[0.4]" />
          <div className="h-full bg-warning/20 flex-[0.2]" />
          <div className="h-full bg-success/20 flex-[0.4]" />
        </div>
        <div
          className="absolute top-0 h-full w-1 bg-white rounded-full transition-all"
          style={{ left: `${pct}%`, transform: "translateX(-50%)" }}
        />
      </div>
      <div className="flex justify-between text-[9px] text-muted-foreground/60 font-mono">
        <span>Anti-pers.</span>
        <span>Random</span>
        <span>Persistent</span>
      </div>
    </div>
  );
}

function SignalIntelligencePanel({ candidateId }: { candidateId: number }) {
  const { data, isLoading } = useQuery<SignalIntelligenceData>({
    queryKey: [`/api/candidates/${candidateId}/signal-intelligence`],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/candidates/${candidateId}/signal-intelligence`, { signal });
      if (!res.ok) throw new Error("Failed to fetch signal intelligence");
      return res.json();
    },
    enabled: !isNaN(candidateId),
  });

  if (isLoading) {
    return (
      <div className="glass-panel rounded-2xl p-6 border border-border/30 animate-pulse">
        <div className="h-4 bg-secondary/50 rounded w-40 mb-4" />
        <div className="space-y-3">
          <div className="h-3 bg-secondary/50 rounded w-full" />
          <div className="h-3 bg-secondary/50 rounded w-3/4" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const regimeStyle = data.regime ? (REGIME_STYLES[data.regime] ?? REGIME_STYLES["BAL"]) : null;
  const predatorIcon = data.predatorPreset ? PREDATOR_ICONS[data.predatorPreset] : null;
  const pePercent = data.permutationEntropy != null ? Math.round(data.permutationEntropy * 100) : null;
  const peColor = pePercent == null ? "bg-muted-foreground/30" :
    pePercent >= 75 ? "bg-destructive" :
    pePercent >= 50 ? "bg-warning" :
    "bg-success";

  return (
    <div className="glass-panel rounded-2xl p-6 space-y-5 border border-purple-500/20 bg-purple-500/5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Waves className="w-5 h-5 text-purple-400" />
          <h2 className="text-sm font-mono uppercase tracking-wider text-white">Signal Intelligence</h2>
        </div>
        {data.regime && regimeStyle && (
          <div className="flex items-center gap-2">
            {predatorIcon && (
              <span className="text-base" title={`Predator Preset: ${data.predatorPreset}`}>
                {predatorIcon}
              </span>
            )}
            <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold border tracking-widest", regimeStyle.badge)}>
              {data.regime}
            </span>
          </div>
        )}
      </div>

      {!data.sufficientData ? (
        <div className="flex items-center gap-3 py-3">
          <FlaskConical className="w-8 h-8 text-muted-foreground/40 shrink-0" />
          <div>
            <p className="text-sm text-muted-foreground">{data.interpretation}</p>
            <p className="text-[10px] text-muted-foreground/50 mt-1 font-mono">
              {data.dataPointCount} / 5 data points collected
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {data.hurstScore != null && <HurstGauge value={data.hurstScore} />}

          {pePercent != null && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Permutation Entropy (PE)</span>
                <span className={clsx(
                  "font-mono font-bold",
                  pePercent >= 75 ? "text-destructive" : pePercent >= 50 ? "text-warning" : "text-success"
                )}>
                  {pePercent}% · {data.complexityLabel}
                </span>
              </div>
              <div className="h-2 bg-secondary/50 rounded-full overflow-hidden">
                <div
                  className={clsx("h-full rounded-full transition-all", peColor)}
                  style={{ width: `${pePercent}%` }}
                />
              </div>
              <div className="flex justify-between text-[9px] text-muted-foreground/60 font-mono">
                <span>Predictable</span>
                <span>Complex</span>
                <span>Chaotic</span>
              </div>
            </div>
          )}

          {data.regimeDescription && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-secondary/20 border border-border/30">
              <span className="text-base shrink-0">{predatorIcon}</span>
              <p className="text-xs text-slate-300">{data.regimeDescription}</p>
            </div>
          )}

          <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20">
            <p className="text-sm text-white font-medium leading-relaxed">{data.interpretation}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function ScoreAxis({
  label,
  value,
  max = 1,
  unit = "%",
  color = "primary",
  icon,
}: {
  label: string;
  value: number | null | undefined;
  max?: number;
  unit?: string;
  color?: string;
  icon?: React.ReactNode;
}) {
  if (value == null) return null;
  const pct = Math.min(100, Math.round((value / max) * 100));
  const colorMap: Record<string, string> = {
    primary: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    destructive: "bg-destructive",
    purple: "bg-purple-400",
  };
  const textMap: Record<string, string> = {
    primary: "text-primary",
    success: "text-success",
    warning: "text-warning",
    destructive: "text-destructive",
    purple: "text-purple-400",
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground flex items-center gap-1.5">
          {icon}
          {label}
        </span>
        <span className={clsx("font-mono font-bold", textMap[color] ?? "text-white")}>
          {max === 100 ? Math.round(value) : pct}{unit}
        </span>
      </div>
      <div className="h-2 bg-secondary/50 rounded-full overflow-hidden">
        <div
          className={clsx("h-full rounded-full transition-all", colorMap[color] ?? "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function PELayerBar({
  label,
  value,
  color,
  icon,
}: {
  label: string;
  value: number;
  color: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground flex items-center gap-1.5">
          {icon}
          {label}
        </span>
        <span className="font-mono font-bold" style={{ color }}>{value}%</span>
      </div>
      <div className="h-2 bg-secondary/50 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${Math.min(value, 100)}%`, background: color }}
        />
      </div>
    </div>
  );
}

type Opportunity = {
  id: number;
  candidateId: number;
  jobId: number | null;
  company: string | null;
  hookType: string | null;
  channel: string | null;
  opportunityScore: number;
  matchFitScore: number;
  timingReadinessScore: number;
  closeProbabilityScore: number;
  estimatedFee: number;
  expectedValue: number;
  confidenceLevel: string;
  whyNow: string[];
  counterEvidence: string[];
  missingSignals: string[];
  decisionSentence: string | null;
  recommendedAction: string | null;
  hookUsed: string | null;
  channelUsed: string | null;
  outcome: string | null;
  actedAt: string | null;
  createdAt: string;
};

type OutcomeRecord = {
  id: number;
  candidateId: number;
  outcomeType: string;
  channel: string | null;
  hookUsed: string | null;
  notes: string | null;
  querySource: string | null;
  roleTemplateId: number | null;
  decisionSource: string | null;
  templateScoreDelta: number | null;
  createdAt: string;
};

const OUTCOME_COLORS: Record<string, string> = {
  interested: "text-success border-success/30 bg-success/10",
  replied: "text-blue-400 border-blue-400/30 bg-blue-400/10",
  booked: "text-primary border-primary/30 bg-primary/10",
  call_booked: "text-primary border-primary/30 bg-primary/10",
  placed: "text-success border-success/30 bg-success/10",
  no_reply: "text-muted-foreground border-border/30 bg-secondary/30",
  not_interested: "text-destructive border-destructive/30 bg-destructive/10",
  ghosted: "text-warning border-warning/30 bg-warning/10",
  rejected: "text-destructive border-destructive/30 bg-destructive/10",
};

const RECOMMENDED_ACTION_STYLES: Record<string, string> = {
  send_message: "text-primary bg-primary/10 border-primary/30",
  book_call: "text-success bg-success/10 border-success/30",
  warm_up: "text-warning bg-warning/10 border-warning/30",
  park: "text-muted-foreground bg-secondary/50 border-border/30",
  reanimate: "text-purple-400 bg-purple-400/10 border-purple-400/30",
  pitch_job: "text-blue-400 bg-blue-400/10 border-blue-400/30",
};

export default function CandidateProfile() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [showMessage, setShowMessage] = useState(false);
  const [showWhyScore, setShowWhyScore] = useState(false);
  const [rescoring, setRescoring] = useState(false);
  const queryClient = useQueryClient();

  const candidateId = parseInt(params.id ?? "");

  const { data: candidate, isLoading, isError } = useGetCandidate(candidateId, {
    query: { enabled: !isNaN(candidateId) },
  });

  const { data: opportunities } = useQuery<Opportunity[]>({
    queryKey: [`/api/candidates/${candidateId}/opportunities`],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/candidates/${candidateId}/opportunities`, { signal });
      if (!res.ok) throw new Error("Failed to fetch opportunities");
      return res.json();
    },
    enabled: !isNaN(candidateId) && activeTab === "opportunities",
  });

  const { data: outcomes } = useQuery<OutcomeRecord[]>({
    queryKey: [`/api/candidates/${candidateId}/outcomes`],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/candidates/${candidateId}/outcomes`, { signal });
      if (!res.ok) throw new Error("Failed to fetch outcomes");
      return res.json();
    },
    enabled: !isNaN(candidateId) && activeTab === "outreach",
  });

  if (isNaN(candidateId)) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto pt-12 text-center">
          <h2 className="text-xl font-bold text-destructive">Invalid candidate ID</h2>
        </div>
      </Layout>
    );
  }

  if (isLoading) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto space-y-6 pb-20">
          <div className="h-10 w-32 rounded-lg bg-secondary/40 animate-pulse" />
          <div className="h-40 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
          <div className="h-64 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (isError || !candidate) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto pt-12 text-center space-y-4">
          <Target className="w-12 h-12 text-muted-foreground mx-auto opacity-40" />
          <h2 className="text-xl font-bold text-white">Candidate not found</h2>
          <p className="text-muted-foreground">This candidate may have been removed or doesn't exist.</p>
          <button
            onClick={() => navigate("/")}
            className="px-4 py-2 rounded-xl bg-secondary border border-border/50 text-sm text-white hover:bg-secondary/80 transition-colors"
          >
            Back to Feed
          </button>
        </div>
      </Layout>
    );
  }

  let priorityLabel = "PARK 90 DAYS";
  let priorityColor = "text-destructive border-destructive/30 bg-destructive/10";
  if (candidate.outreachPriority >= 0.70) {
    priorityLabel = "CONTACT NOW";
    priorityColor = "text-success border-success/30 bg-success/10";
  } else if (candidate.outreachPriority >= 0.55) {
    priorityLabel = "THIS WEEK";
    priorityColor = "text-primary border-primary/30 bg-primary/10";
  } else if (candidate.outreachPriority >= 0.40) {
    priorityLabel = "WARM UP";
    priorityColor = "text-warning border-warning/30 bg-warning/10";
  }

  const stateColors: Record<string, string> = {
    STABLE: "bg-slate-800 text-slate-300 border-slate-700",
    OPENING: "bg-blue-900/40 text-blue-300 border-blue-800",
    SWITCHING: "bg-warning/20 text-warning border-warning/40",
    URGENT: "bg-destructive/20 text-destructive border-destructive/40",
  };

  const archetypeLabel = candidate.candidateType;

  const topOpportunity = opportunities && opportunities.length > 0 ? opportunities[0] : null;

  return (
    <Layout>
      <div className="max-w-4xl mx-auto space-y-6 pb-20">
        <div className="flex items-center gap-3">
          <button
            onClick={() => window.history.back()}
            className="p-2.5 rounded-xl border border-border/50 hover:bg-secondary/50 text-muted-foreground hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-muted-foreground text-sm">Back</span>
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-4">
            {candidate.avatarUrl ? (
              <img
                src={candidate.avatarUrl}
                alt={candidate.username}
                className="w-16 h-16 rounded-2xl border border-border/40 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-secondary/50 border border-border/40 flex items-center justify-center shrink-0">
                <User className="w-8 h-8 text-muted-foreground" />
              </div>
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 flex-wrap mb-1">
                <h1 className="text-2xl font-display font-bold text-white">
                  {candidate.fullName || candidate.username}
                </h1>
                <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold border", stateColors[candidate.state] ?? stateColors.STABLE)}>
                  {candidate.state}
                </span>
                <span className={clsx("px-3 py-1 rounded-full border text-xs font-bold tracking-widest", priorityColor)}>
                  {priorityLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  {candidate.role || "Unknown Role"}
                </span>
                {candidate.location && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    {candidate.location}
                  </span>
                )}
                {candidate.profileUrl && (
                  <a
                    href={candidate.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline text-xs font-mono"
                  >
                    @{candidate.username}
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-2 mt-3">
                <span className="px-2.5 py-1 rounded-md bg-secondary border border-border/50 text-xs font-medium text-primary flex items-center gap-1.5">
                  <Crosshair className="w-3 h-3" /> {archetypeLabel}
                </span>
                {candidate.evidenceCount != null && candidate.evidenceCount <= 2 && (
                  <span className="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-600 text-xs font-bold text-slate-400 flex items-center gap-1.5 tracking-wide">
                    <ShieldAlert className="w-3 h-3" /> LOW CONFIDENCE
                  </span>
                )}
                {candidate.confidenceLevel && (
                  <span className={clsx(
                    "px-2.5 py-1 rounded-md border text-xs font-bold uppercase tracking-wide",
                    candidate.confidenceLevel === "high" ? "bg-success/10 border-success/30 text-success" :
                    candidate.confidenceLevel === "medium" ? "bg-warning/10 border-warning/30 text-warning" :
                    "bg-slate-800 border-slate-600 text-slate-400"
                  )}>
                    {candidate.confidenceLevel} confidence
                  </span>
                )}
                {candidate.stack?.slice(0, 6).map(tech => (
                  <span key={tech} className="px-2 py-1 rounded-md bg-card border border-border/50 text-xs text-muted-foreground">
                    {tech}
                  </span>
                ))}
                {candidate.stack?.length > 6 && (
                  <span className="px-2 py-1 rounded-md bg-card border border-border/50 text-xs text-muted-foreground">
                    +{candidate.stack.length - 6}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setShowMessage(true)}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/30 text-primary text-sm font-medium transition-all flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" /> Write Message
            </button>
          </div>
        </div>

        <div className="flex gap-1 bg-card/30 border border-border/30 rounded-xl p-1">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                "flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all",
                activeTab === tab.id
                  ? "bg-secondary text-white shadow"
                  : "text-muted-foreground hover:text-white"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="glass-panel rounded-2xl p-6 space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider">Scoring</h2>
                <button
                  onClick={async () => {
                    setRescoring(true);
                    try {
                      await fetch(`${import.meta.env.BASE_URL}api/candidates/${candidateId}/rescore`, { method: "POST" });
                      await queryClient.invalidateQueries({ queryKey: [`/api/candidates/${candidateId}`] });
                    } catch (_) {}
                    setRescoring(false);
                  }}
                  disabled={rescoring}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary/50 hover:bg-secondary border border-border/40 text-xs text-muted-foreground hover:text-white transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={clsx("w-3 h-3", rescoring && "animate-spin")} />
                  Rescore
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-primary" />
                    Placement Energy (Composite)
                  </span>
                  <span className={clsx(
                    "text-3xl font-display font-bold",
                    candidate.placementEnergy >= 70 ? "text-success" :
                    candidate.placementEnergy >= 45 ? "text-warning" : "text-destructive"
                  )}>{candidate.placementEnergy}</span>
                </div>
                <div className="h-3 bg-secondary/50 rounded-full overflow-hidden">
                  <div
                    className={clsx("h-full rounded-full transition-all", candidate.placementEnergy >= 70 ? "bg-success" : candidate.placementEnergy >= 45 ? "bg-warning" : "bg-destructive")}
                    style={{ width: `${candidate.placementEnergy}%` }}
                  />
                </div>
                <div className="text-[10px] text-muted-foreground/50 font-mono text-right">
                  Reply×0.25 + Interest×0.35 + Placement×0.40
                </div>
              </div>

              {(candidate.replyProb != null || candidate.interestProb != null || candidate.placementProb != null) && (
                <div className="space-y-3">
                  <div className="text-xs font-mono uppercase text-muted-foreground tracking-wider">3-Layer Breakdown</div>
                  {candidate.replyProb != null && (
                    <PELayerBar label="Reply Probability" value={candidate.replyProb} color="#14d870" icon={<MessageSquare className="w-3.5 h-3.5" />} />
                  )}
                  {candidate.interestProb != null && (
                    <PELayerBar label="Interest Probability" value={candidate.interestProb} color="#e8c030" icon={<Heart className="w-3.5 h-3.5" />} />
                  )}
                  {candidate.placementProb != null && (
                    <PELayerBar label="Placement Probability" value={candidate.placementProb} color="#6480ff" icon={<Award className="w-3.5 h-3.5" />} />
                  )}
                  <button
                    onClick={() => setShowWhyScore(v => !v)}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-white transition-colors mt-1"
                  >
                    {showWhyScore ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    Why this score?
                  </button>
                  {showWhyScore && (
                    <div className="p-4 rounded-xl bg-card/50 border border-border/40 space-y-4 text-xs">
                      <div>
                        <div className="font-mono text-success mb-1.5 flex items-center gap-1"><MessageSquare className="w-3 h-3" /> Reply layer — key signals</div>
                        <div className="space-y-1 text-muted-foreground">
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />Contactability: {Math.round((candidate.contactability ?? 0) * 100)}% — primary driver of reply likelihood</div>
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-success/60 shrink-0" />Activity spike signals from GitHub momentum and switch probability</div>
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-success/40 shrink-0" />Channel fit: {candidate.bestChannel ?? "unset"}</div>
                          {(candidate.contactability ?? 0) < 0.4 && (
                            <div className="flex items-center gap-1.5 text-destructive/80"><span className="w-1.5 h-1.5 rounded-full bg-destructive shrink-0" />Low contactability is dragging reply probability</div>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-warning mb-1.5 flex items-center gap-1"><Heart className="w-3 h-3" /> Interest layer — key signals</div>
                        <div className="space-y-1 text-muted-foreground">
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" />Role fit depth and stack overlap quality</div>
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-warning/60 shrink-0" />Tenure: {candidate.state === "SWITCHING" || candidate.state === "URGENT" ? "In active switch window" : "Switch window timing"}</div>
                          {candidate.candidateType === "Freelance Contractor" && (
                            <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-warning/40 shrink-0" />Freelance comp gap proxy active</div>
                          )}
                          {candidate.state === "STABLE" && (
                            <div className="flex items-center gap-1.5 text-destructive/80"><span className="w-1.5 h-1.5 rounded-full bg-destructive shrink-0" />Stable state — low urgency signal drags interest score</div>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-primary mb-1.5 flex items-center gap-1"><Award className="w-3 h-3" /> Placement layer — key signals</div>
                        <div className="space-y-1 text-muted-foreground">
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />Company process speed and offer acceptance signals</div>
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-primary/60 shrink-0" />Candidate passiveness: {candidate.state} — {candidate.state === "STABLE" ? "high resistance" : candidate.state === "SWITCHING" ? "low resistance" : "moderate"}</div>
                          <div className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-primary/40 shrink-0" />Narrative alignment from bio and switch reason signals</div>
                          {(candidate.redFlagCount ?? 0) > 0 && (
                            <div className="flex items-center gap-1.5 text-destructive/80"><span className="w-1.5 h-1.5 rounded-full bg-destructive shrink-0" />{candidate.redFlagCount} red flag(s) — process risk elevated</div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                {candidate.qualificationScore != null && (
                  <ScoreAxis
                    label="Qualification"
                    value={candidate.qualificationScore}
                    max={100}
                    unit=""
                    color="primary"
                    icon={<BrainCircuit className="w-3.5 h-3.5" />}
                  />
                )}
                {candidate.activationScore != null && (
                  <ScoreAxis
                    label="Activation"
                    value={candidate.activationScore}
                    color="warning"
                    icon={<Activity className="w-3.5 h-3.5" />}
                  />
                )}
                <ScoreAxis
                  label="Switch Probability"
                  value={candidate.switchProbability}
                  color="warning"
                  icon={<TrendingUp className="w-3.5 h-3.5" />}
                />
                <ScoreAxis
                  label="Reachability"
                  value={candidate.contactability}
                  color="success"
                  icon={<Target className="w-3.5 h-3.5" />}
                />
                {candidate.alphaScore != null && (
                  <ScoreAxis
                    label="Alpha Score (EV)"
                    value={candidate.alphaScore}
                    color="purple"
                    icon={<BarChart2 className="w-3.5 h-3.5" />}
                  />
                )}
                {candidate.priorityScore != null && (
                  <ScoreAxis
                    label="Priority Score"
                    value={candidate.priorityScore}
                    color="primary"
                    icon={<Zap className="w-3.5 h-3.5" />}
                  />
                )}
              </div>

              {candidate.templateScoreDelta != null && candidate.templateScoreDelta !== 0 && (
                <div className="p-3 rounded-xl bg-card/50 border border-border/40 text-xs font-mono">
                  <span className="text-muted-foreground">Template Score Delta: </span>
                  <span className={clsx(
                    "font-bold",
                    candidate.templateScoreDelta > 0 ? "text-success" : "text-destructive"
                  )}>
                    {candidate.templateScoreDelta > 0 ? "+" : ""}{candidate.templateScoreDelta}
                  </span>
                  {candidate.templateScoreReasons && candidate.templateScoreReasons.length > 0 && (
                    <div className="mt-2 space-y-0.5 text-muted-foreground">
                      {candidate.templateScoreReasons.map((reason, i) => (
                        <div key={i}>· {reason}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {(candidate.redFlags && candidate.redFlags.length > 0) || (candidate.positiveSignals && candidate.positiveSignals.length > 0) ? (
              <div className="glass-panel rounded-2xl p-6 space-y-4">
                <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider">Signals</h2>

                {candidate.positiveSignals && candidate.positiveSignals.length > 0 && (
                  <div>
                    <div className="text-xs font-mono uppercase text-success mb-2 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" /> Positive Signals
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {candidate.positiveSignals.map((signal, i) => (
                        <span key={i} className="px-2.5 py-1 rounded-full text-xs bg-success/10 border border-success/20 text-success flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 shrink-0" /> {signal}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {candidate.redFlags && candidate.redFlags.length > 0 && (
                  <div>
                    <div className="text-xs font-mono uppercase text-warning mb-2 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> Red Flags
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {candidate.redFlags.map((flag, i) => (
                        <span key={i} className="px-2.5 py-1 rounded-full text-xs bg-warning/10 border border-warning/20 text-warning flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" /> {flag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            <GhostingRiskPanel candidateId={candidateId} score={candidate.ghostingRiskScore} />

            <SignalIntelligencePanel candidateId={candidateId} />

            {candidate.switchReason && candidate.switchReason !== "No explicit signal" && (
              <div className="glass-panel rounded-2xl p-6">
                <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider mb-3">Switch Reason</h2>
                <p className="text-slate-300 italic text-sm border-l-2 border-l-warning/50 pl-3">
                  "{candidate.switchReason}"
                </p>
              </div>
            )}

            {candidate.lastOutreach && (
              <div className="glass-panel rounded-2xl p-6">
                <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider mb-2">Last Outreach</h2>
                <div className="flex items-center gap-2 text-sm">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <span className="text-white">
                    {formatDistanceToNow(new Date(candidate.lastOutreach), { addSuffix: true })}
                  </span>
                </div>
              </div>
            )}

            {candidate.notes && (
              <div className="glass-panel rounded-2xl p-6">
                <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider mb-2">Notes</h2>
                <p className="text-sm text-slate-300">{candidate.notes}</p>
              </div>
            )}
          </div>
        )}

        {activeTab === "timeline" && (
          <div className="glass-panel rounded-2xl p-6">
            <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider mb-4">Full Timeline</h2>
            <FullTimeline candidateId={candidateId} />
          </div>
        )}

        {activeTab === "opportunities" && (
          <div className="space-y-4">
            {!opportunities ? (
              <div className="space-y-3">
                {[1, 2].map(i => (
                  <div key={i} className="h-32 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
                ))}
              </div>
            ) : opportunities.length === 0 ? (
              <div className="glass-panel rounded-2xl p-12 text-center border-dashed">
                <Building2 className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-40" />
                <h3 className="text-white font-medium mb-1">No Opportunities Linked</h3>
                <p className="text-muted-foreground text-sm">Run job matching to generate scored opportunities for this candidate.</p>
              </div>
            ) : (
              opportunities.map(opp => (
                <div key={opp.id} className="glass-panel rounded-2xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {opp.company && (
                          <h3 className="font-display font-bold text-white flex items-center gap-1.5">
                            <Building2 className="w-4 h-4 text-muted-foreground" />
                            {opp.company}
                          </h3>
                        )}
                        {opp.recommendedAction && (
                          <span className={clsx(
                            "px-2 py-0.5 rounded text-[10px] font-bold border uppercase tracking-wide",
                            RECOMMENDED_ACTION_STYLES[opp.recommendedAction] ?? "text-muted-foreground border-border/30"
                          )}>
                            {opp.recommendedAction.replace(/_/g, " ")}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-1 text-xs text-muted-foreground">
                        {opp.hookType && <span className="font-mono">{opp.hookType}</span>}
                        {opp.channel && <span>via {opp.channel}</span>}
                        <span className={clsx(
                          "font-mono uppercase text-[10px] font-bold px-1.5 py-0.5 rounded border",
                          opp.confidenceLevel === "high" ? "text-success border-success/30 bg-success/10" :
                          opp.confidenceLevel === "medium" ? "text-warning border-warning/30 bg-warning/10" :
                          "text-slate-400 border-slate-600 bg-slate-800"
                        )}>
                          {opp.confidenceLevel}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-2xl font-display font-bold text-white">
                        {Math.round(opp.opportunityScore * 100)}%
                      </div>
                      <div className="text-[10px] text-muted-foreground font-mono">opp score</div>
                    </div>
                  </div>

                  {opp.decisionSentence && (
                    <p className="text-sm text-slate-300 italic border-l-2 border-l-primary/50 pl-3">
                      {opp.decisionSentence}
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    {[
                      { label: "Match Fit", value: opp.matchFitScore },
                      { label: "Timing", value: opp.timingReadinessScore },
                      { label: "Close Prob", value: opp.closeProbabilityScore },
                    ].map(({ label, value }) => (
                      <div key={label} className="bg-secondary/30 rounded-xl p-2.5 text-center">
                        <div className="text-muted-foreground mb-0.5">{label}</div>
                        <div className="font-mono font-bold text-white">{Math.round(value * 100)}%</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-4 text-xs font-mono">
                    <div>
                      <span className="text-muted-foreground">Est. Fee: </span>
                      <span className="text-white font-bold">€{opp.estimatedFee.toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Exp. Value: </span>
                      <span className={clsx("font-bold", opp.expectedValue > 0 ? "text-success" : "text-muted-foreground")}>
                        €{opp.expectedValue.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {opp.whyNow && opp.whyNow.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {opp.whyNow.map((w, i) => (
                        <span key={i} className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 border border-success/20 text-success">
                          ✓ {w}
                        </span>
                      ))}
                    </div>
                  )}

                  {opp.counterEvidence && opp.counterEvidence.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {opp.counterEvidence.map((c, i) => (
                        <span key={i} className="text-[10px] px-2 py-0.5 rounded-full bg-destructive/10 border border-destructive/20 text-destructive">
                          ✗ {c}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === "outreach" && (
          <div className="space-y-6">
            <KnowledgeInfluencePanel candidateId={candidateId} />

            <div className="glass-panel rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider">Past Outcomes</h2>
                {outcomes && outcomes.length > 0 && (
                  <span className="text-xs font-mono text-muted-foreground">{outcomes.length} records</span>
                )}
              </div>

              {!outcomes ? (
                <div className="space-y-2">
                  {[1, 2].map(i => (
                    <div key={i} className="h-16 rounded-xl bg-secondary/30 animate-pulse" />
                  ))}
                </div>
              ) : outcomes.length === 0 ? (
                <div className="py-8 text-center">
                  <BarChart2 className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-40" />
                  <p className="text-sm text-muted-foreground">No outreach outcomes recorded yet.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {outcomes.map(outcome => (
                    <div key={outcome.id} className="flex items-start gap-3 p-3 rounded-xl bg-secondary/20 border border-border/30">
                      <div className={clsx(
                        "px-2 py-0.5 rounded text-[10px] font-bold border uppercase tracking-wide shrink-0 mt-0.5",
                        OUTCOME_COLORS[outcome.outcomeType] ?? "text-muted-foreground border-border/30 bg-secondary/30"
                      )}>
                        {outcome.outcomeType.replace(/_/g, " ")}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                          {outcome.channel && <span>via {outcome.channel}</span>}
                          {outcome.hookUsed && <span className="font-mono">{outcome.hookUsed}</span>}
                          {outcome.decisionSource && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary border border-border/40">
                              {outcome.decisionSource.replace(/_/g, " ")}
                            </span>
                          )}
                          {outcome.templateScoreDelta != null && outcome.templateScoreDelta !== 0 && (
                            <span className={clsx("font-mono text-[10px]", outcome.templateScoreDelta > 0 ? "text-success" : "text-destructive")}>
                              {outcome.templateScoreDelta > 0 ? "+" : ""}{outcome.templateScoreDelta} tpl
                            </span>
                          )}
                        </div>
                        {outcome.notes && (
                          <p className="text-xs text-slate-300 mt-1 italic">{outcome.notes}</p>
                        )}
                        <div className="text-[10px] text-muted-foreground/60 mt-1">
                          {formatDistanceToNow(new Date(outcome.createdAt), { addSuffix: true })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-panel rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider">Generate Outreach</h2>
              <p className="text-sm text-muted-foreground">
                Generate an AI-crafted message for <span className="text-white">{candidate.fullName || candidate.username}</span>
                {topOpportunity?.company ? ` at ${topOpportunity.company}` : ""}.
              </p>
              <button
                onClick={() => setShowMessage(true)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/30 text-primary text-sm font-medium transition-all flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" /> Generate Message
              </button>
            </div>
          </div>
        )}
      </div>

      {showMessage && (
        <MessageModal candidate={candidate} onClose={() => setShowMessage(false)} />
      )}
    </Layout>
  );
}

type FeedbackRecord = {
  id: number;
  patternId: number | null;
  candidateId: number | null;
  observedPattern: string | null;
  observedOutcome: string;
  confidence: number;
  isPositive: boolean;
  outreachContext: {
    channel?: string;
    hookUsed?: string;
    patternIdsUsed?: number[];
  } | null;
  createdAt: string;
};

function KnowledgeInfluencePanel({ candidateId }: { candidateId: number }) {
  const { data: feedback = [] } = useQuery<FeedbackRecord[]>({
    queryKey: [`/api/knowledge/feedback`, candidateId],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/knowledge/feedback`);
      if (!res.ok) throw new Error("Failed to fetch feedback");
      const all: FeedbackRecord[] = await res.json();
      return all.filter((f) => f.candidateId === candidateId || f.observedOutcome === "outreach_generated");
    },
  });

  const candidateFeedback = feedback.filter((f) => f.candidateId === candidateId);
  const outreachGenerations = candidateFeedback.filter((f) => f.observedOutcome === "outreach_generated");
  const outcomeFeedback = candidateFeedback.filter((f) => f.observedOutcome !== "outreach_generated");

  if (candidateFeedback.length === 0) return null;

  return (
    <div className="glass-panel rounded-2xl p-6 space-y-4">
      <h2 className="text-sm font-mono uppercase text-muted-foreground tracking-wider flex items-center gap-2">
        <Brain className="w-4 h-4 text-primary" />
        Knowledge Influence
      </h2>

      {outreachGenerations.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {outreachGenerations.length} outreach generation{outreachGenerations.length > 1 ? "s" : ""} influenced by knowledge patterns
          </p>
          {outreachGenerations.slice(0, 3).map((f) => (
            <div key={f.id} className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs space-y-1">
              <div className="flex items-center gap-2 text-primary font-medium">
                <Sparkles className="w-3 h-3" />
                {f.observedPattern ?? "Outreach generated"}
                {f.outreachContext?.patternIdsUsed && f.outreachContext.patternIdsUsed.length > 0 && (
                  <span className="text-muted-foreground">
                    — influenced by {f.outreachContext.patternIdsUsed.length} pattern{f.outreachContext.patternIdsUsed.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              {f.outreachContext?.channel && (
                <div className="text-muted-foreground">
                  Channel: {f.outreachContext.channel}
                  {f.outreachContext.hookUsed ? ` · Hook: ${f.outreachContext.hookUsed}` : ""}
                </div>
              )}
              <div className="text-muted-foreground/60">{formatDistanceToNow(new Date(f.createdAt), { addSuffix: true })}</div>
            </div>
          ))}
        </div>
      )}

      {outcomeFeedback.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Learning feedback from outcomes</p>
          {outcomeFeedback.slice(0, 3).map((f) => (
            <div key={f.id} className={clsx(
              "p-3 rounded-xl border text-xs space-y-1",
              f.isPositive ? "bg-success/5 border-success/20" : "bg-destructive/5 border-destructive/20"
            )}>
              <div className={clsx("font-medium", f.isPositive ? "text-success" : "text-destructive")}>
                {f.isPositive ? "✓" : "✗"} {f.observedOutcome.replace(/_/g, " ")}
              </div>
              {f.observedPattern && <div className="text-muted-foreground">{f.observedPattern}</div>}
              <div className="text-muted-foreground/60">
                Confidence: {Math.round(f.confidence * 100)}% · {formatDistanceToNow(new Date(f.createdAt), { addSuffix: true })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FullTimeline({ candidateId }: { candidateId: number }) {
  const { data: events, isLoading } = useGetCandidateTimeline(candidateId, {
    query: { queryKey: [`/api/candidates/${candidateId}/timeline`] },
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map(i => (
          <div key={i} className="h-10 rounded-xl bg-secondary/30 animate-pulse" />
        ))}
      </div>
    );
  }

  if (!events || events.length === 0) {
    return (
      <div className="py-8 text-center">
        <Clock className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-40" />
        <p className="text-sm text-muted-foreground">No events recorded yet.</p>
      </div>
    );
  }

  const EVENT_CONFIG: Record<string, { label: string; color: string }> = {
    imported: { label: "Imported", color: "text-primary bg-primary/10 border-primary/20" },
    promoted: { label: "Promoted", color: "text-success bg-success/10 border-success/20" },
    parked: { label: "Parked", color: "text-warning bg-warning/10 border-warning/20" },
    rejected: { label: "Rejected", color: "text-destructive bg-destructive/10 border-destructive/20" },
    state_changed: { label: "State Changed", color: "text-blue-400 bg-blue-400/10 border-blue-400/20" },
    outcome_logged: { label: "Outcome Logged", color: "text-purple-400 bg-purple-400/10 border-purple-400/20" },
    contacted: { label: "Contacted", color: "text-cyan-400 bg-cyan-400/10 border-cyan-400/20" },
    note_updated: { label: "Note Updated", color: "text-slate-400 bg-slate-400/10 border-slate-400/20" },
  };

  return (
    <div className="space-y-3">
      {events.map((event: { id: number; eventType: string; fromStatus?: string | null; toStatus?: string | null; reason?: string | null; metadata?: Record<string, string> | null; createdAt: string }) => {
        const config = EVENT_CONFIG[event.eventType] ?? EVENT_CONFIG.note_updated!;
        const meta = event.metadata as Record<string, string> | null;
        let detail = "";
        if (event.toStatus && event.fromStatus && event.fromStatus !== event.toStatus) {
          detail = `${event.fromStatus} → ${event.toStatus}`;
        } else if (event.toStatus) {
          detail = event.toStatus;
        } else if (meta?.outcomeType) {
          detail = meta.outcomeType;
        }

        return (
          <div key={event.id} className="flex items-start gap-3 text-xs p-3 rounded-xl bg-secondary/10 border border-border/20">
            <div className={clsx("mt-0.5 px-2 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wide shrink-0", config.color)}>
              {config.label}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-baseline gap-1.5">
                {detail && (
                  <span className="text-muted-foreground font-mono text-[10px]">{detail}</span>
                )}
                {event.reason && (
                  <span className="px-1.5 py-0.5 rounded bg-secondary border border-border/50 text-muted-foreground font-medium text-[10px]">
                    {event.reason.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())}
                  </span>
                )}
              </div>
              <div className="text-muted-foreground/60 mt-0.5">
                {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
