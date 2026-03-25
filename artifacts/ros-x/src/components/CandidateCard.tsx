import { useState } from "react";
import { Link } from "wouter";
import { User, MapPin, Zap, Activity, BrainCircuit, Crosshair, Sparkles, AlertTriangle, ShieldAlert, PauseCircle, XCircle, ChevronDown, ChevronUp, GitBranch, TrendingUp, Shield, MessageCircle, Brain, Ghost, RefreshCw, ChevronRight } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { clsx } from "clsx";
import type { Candidate } from "@workspace/api-client-react";
import { useUpdateCandidateStatus } from "@workspace/api-client-react";
import { OutreachRecommendation } from "@/components/OutreachRecommendation";
import { ReasonPicker } from "@/components/ReasonPicker";
import { CandidateTimeline } from "@/components/CandidateTimeline";
import { ConnectedTalent } from "@/components/ConnectedTalent";
import { useQueryClient } from "@tanstack/react-query";

function AxisBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground w-12 shrink-0">{label}</span>
      <div className="flex-1 h-1.5 rounded-full bg-secondary">
        <div
          className="h-1.5 rounded-full transition-all duration-500"
          style={{ width: `${Math.min(value, 100)}%`, background: color }}
        />
      </div>
      <span className="text-[10px] font-mono text-white w-6 text-right">{value}</span>
    </div>
  );
}

function GitHubSignalBar({ label, value }: { label: string; value: number }) {
  const pct = Math.round(value * 100);
  const color = pct >= 70 ? "#14d870" : pct >= 40 ? "#e8c030" : "#6480ff";
  return (
    <div className="flex items-center gap-2">
      <span className="text-[9px] font-mono text-muted-foreground w-16 shrink-0">{label}</span>
      <div className="flex-1 h-1 rounded-full bg-secondary">
        <div
          className="h-1 rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
      <span className="text-[9px] font-mono" style={{ color }}>{pct}</span>
    </div>
  );
}

type Props = {
  candidate: Candidate;
  onLogOutcome: (candidate: Candidate) => void;
  onGenerateMessage: (candidate: Candidate) => void;
  index: number;
  templateName?: string | null;
};

const SOURCE_BADGE_LABELS: Record<string, string> = {
  github: "GH", stackoverflow: "SO", hackernews: "HN", devto: "DEV", hashnode: "HSH",
  gitlab: "GL", npm: "NPM", pypi: "PY", crates: "RS", reddit: "RDT", meetup: "MU", opencollective: "OC",
};
const SOURCE_BADGE_COLORS: Record<string, string> = {
  github: "bg-green-400/15 text-green-400 border-green-400/30",
  stackoverflow: "bg-orange-400/15 text-orange-400 border-orange-400/30",
  hackernews: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  devto: "bg-purple-400/15 text-purple-400 border-purple-400/30",
  hashnode: "bg-blue-400/15 text-blue-400 border-blue-400/30",
  gitlab: "bg-pink-400/15 text-pink-400 border-pink-400/30",
  npm: "bg-red-400/15 text-red-400 border-red-400/30",
  pypi: "bg-yellow-500/15 text-yellow-500 border-yellow-500/30",
  crates: "bg-orange-600/15 text-orange-500 border-orange-500/30",
  reddit: "bg-rose-400/15 text-rose-400 border-rose-400/30",
  meetup: "bg-pink-500/15 text-pink-500 border-pink-500/30",
  opencollective: "bg-teal-400/15 text-teal-400 border-teal-400/30",
};
function SourceBadgePill({ source }: { source: string }) {
  const cls = SOURCE_BADGE_COLORS[source] ?? "bg-secondary text-muted-foreground border-border";
  const label = SOURCE_BADGE_LABELS[source] ?? source.toUpperCase().slice(0, 4);
  return (
    <span className={clsx("px-2 py-0.5 rounded border text-[10px] font-mono font-bold", cls)}>
      {label}
    </span>
  );
}

function GhostingRiskBadge({ score }: { score?: number | null }) {
  if (score == null || score < 40) return null;
  const isHigh = score >= 70;
  return (
    <span
      title={`Ghosting risk: ${score}/100 — ${isHigh ? "HIGH: candidate likely to drop off" : "ELEVATED: watch for warning signals"}`}
      className={clsx(
        "px-2 py-0.5 rounded-md text-[10px] font-bold border tracking-wide flex items-center gap-1",
        isHigh
          ? "text-destructive border-destructive/40 bg-destructive/15 animate-pulse"
          : "text-warning border-warning/40 bg-warning/10"
      )}
    >
      <Ghost className="w-2.5 h-2.5" />
      {isHigh ? "HIGH GHOST RISK" : "GHOST RISK"} {score}
    </span>
  );
}

const PHASE_CONFIG: Record<string, { color: string; glow: string; desc: string }> = {
  Switching:   { color: "text-success border-success/40 bg-success/15",    glow: "shadow-[0_0_10px_rgba(34,197,94,0.25)]",   desc: "Actively seeking new role" },
  Exploration: { color: "text-primary border-primary/40 bg-primary/15",    glow: "shadow-[0_0_10px_rgba(0,229,255,0.25)]",  desc: "Exploring opportunities" },
  Curiosity:   { color: "text-warning border-warning/40 bg-warning/15",    glow: "shadow-[0_0_8px_rgba(245,158,11,0.2)]",   desc: "Becoming open to change" },
  Friction:    { color: "text-orange-400 border-orange-400/30 bg-orange-900/20", glow: "",                                   desc: "Strong inertia — higher effort required" },
  Stable:      { color: "text-slate-400 border-slate-600 bg-slate-800/50", glow: "",                                        desc: "No active change signals" },
};

const FRICTION_CONFIG: Record<string, { color: string }> = {
  Low:    { color: "text-success" },
  Medium: { color: "text-warning" },
  High:   { color: "text-destructive" },
};

export function CandidateCard({ candidate, onLogOutcome, onGenerateMessage, index, templateName }: Props) {
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);
  const [reasonPickerAction, setReasonPickerAction] = useState<"parked" | "rejected" | null>(null);
  const queryClient = useQueryClient();
  const { mutate: updateStatus, isPending } = useUpdateCandidateStatus();

  const phase = candidate.phase ?? "Stable";
  const phaseConfig = PHASE_CONFIG[phase] ?? PHASE_CONFIG.Stable!;
  const frictionLabel = candidate.frictionLabel ?? "Medium";
  const frictionConfig = FRICTION_CONFIG[frictionLabel] ?? FRICTION_CONFIG.Medium!;
  const responseProbability = candidate.responseProbability ?? null;
  const driftScore = candidate.behavioralDriftScore ?? null;

  const RESPONSE_THRESHOLD = 0.45;
  const showContactNow = candidate.outreachPriority >= 0.70 && (responseProbability === null || responseProbability >= RESPONSE_THRESHOLD);

  let priorityLabel = "PARK 90 DAYS";
  let priorityColor = "text-destructive border-destructive/30 bg-destructive/10 shadow-[0_0_10px_rgba(239,68,68,0.2)]";
  
  if (showContactNow) {
    priorityLabel = "CONTACT NOW";
    priorityColor = "text-success border-success/30 bg-success/10 shadow-[0_0_15px_rgba(34,197,94,0.3)]";
  } else if (candidate.outreachPriority >= 0.70 && responseProbability !== null && responseProbability < RESPONSE_THRESHOLD) {
    priorityLabel = "LOW REPLY RISK";
    priorityColor = "text-warning border-warning/30 bg-warning/10 shadow-[0_0_10px_rgba(245,158,11,0.2)]";
  } else if (candidate.outreachPriority >= 0.55) {
    priorityLabel = "THIS WEEK";
    priorityColor = "text-primary border-primary/30 bg-primary/10 shadow-[0_0_10px_rgba(0,229,255,0.2)]";
  } else if (candidate.outreachPriority >= 0.40) {
    priorityLabel = "WARM UP";
    priorityColor = "text-warning border-warning/30 bg-warning/10 shadow-[0_0_10px_rgba(245,158,11,0.2)]";
  }

  const stateColors: Record<string, string> = {
    STABLE: "bg-slate-800 text-slate-300 border-slate-700",
    OPENING: "bg-blue-900/40 text-blue-300 border-blue-800",
    SWITCHING: "bg-warning/20 text-warning border-warning/40",
    URGENT: "bg-destructive/20 text-destructive border-destructive/40 animate-pulse",
  };

  function handleReasonConfirm(reason: string) {
    if (!reasonPickerAction) return;
    updateStatus(
      { id: candidate.id, data: { feedStatus: reasonPickerAction, reason } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
          setReasonPickerAction(null);
        },
      }
    );
  }

  return (
    <>
      <div 
        className="glass-panel rounded-2xl p-5 md:p-6 transition-all duration-300 hover:shadow-[0_8px_30px_rgba(0,0,0,0.5)] hover:border-border group relative"
        style={{ animationDelay: `${index * 0.05}s` }}
      >
        <div className={clsx("absolute top-0 left-8 right-8 h-[1px] rounded-full blur-[2px]", priorityColor.split(' ')[0].replace('text-', 'bg-'))} />

        <div className="flex flex-col md:flex-row justify-between gap-6">
          <div className="flex-1 space-y-4">
            <div className="flex justify-between md:justify-start items-start gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Link
                    href={`/candidates/${candidate.id}`}
                    className="text-xl font-display font-bold text-white hover:text-primary transition-colors"
                    onClick={e => e.stopPropagation()}
                  >
                    {candidate.fullName || candidate.username}
                  </Link>
                  <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold border", stateColors[candidate.state] || stateColors.STABLE)}>
                    {candidate.state}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1.5"><User className="w-3.5 h-3.5" /> {candidate.role || "Unknown Role"}</span>
                  {candidate.location && <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {candidate.location}</span>}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="px-2.5 py-1 rounded-md bg-secondary border border-border/50 text-xs font-medium text-primary flex items-center gap-1.5">
                <Crosshair className="w-3 h-3" /> {candidate.candidateType}
              </span>
              {(candidate as any).importedFrom && (
                <SourceBadgePill source={(candidate as any).importedFrom} />
              )}
              {candidate.evidenceCount != null && candidate.evidenceCount <= 2 && (
                <span className="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-600 text-xs font-bold text-slate-400 flex items-center gap-1.5 tracking-wide">
                  <ShieldAlert className="w-3 h-3" /> LOW CONFIDENCE
                </span>
              )}
              {candidate.redFlagCount != null && candidate.redFlagCount > 0 && (
                <span className="px-2.5 py-1 rounded-md bg-warning/10 border border-warning/30 text-xs font-bold text-warning flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3" /> {candidate.redFlagCount} FLAG{candidate.redFlagCount > 1 ? "S" : ""}
                </span>
              )}
              {candidate.stack?.slice(0, 4).map(tech => (
                <span key={tech} className="px-2 py-1 rounded-md bg-card border border-border/50 text-xs text-muted-foreground">
                  {tech}
                </span>
              ))}
              {candidate.stack?.length > 4 && (
                <span className="px-2 py-1 rounded-md bg-card border border-border/50 text-xs text-muted-foreground">
                  +{candidate.stack.length - 4}
                </span>
              )}
            </div>

            {/* Behavioral Intelligence Row */}
            {(phase !== "Stable" || driftScore !== null || frictionLabel !== "Medium") && (
              <div className="flex flex-wrap gap-2 items-center">
                <span
                  title={phaseConfig.desc}
                  className={clsx(
                    "px-2 py-0.5 rounded-md text-[10px] font-bold border tracking-wide flex items-center gap-1",
                    phaseConfig.color,
                    phaseConfig.glow
                  )}
                >
                  <Brain className="w-2.5 h-2.5" />
                  {phase.toUpperCase()}
                </span>

                {driftScore !== null && (
                  <span
                    title={`Behavioral drift: ${driftScore}/100 — how much this candidate is actively changing`}
                    className={clsx(
                      "px-2 py-0.5 rounded-md text-[10px] font-mono border flex items-center gap-1",
                      driftScore >= 60 ? "text-primary border-primary/30 bg-primary/10" :
                      driftScore >= 35 ? "text-warning border-warning/30 bg-warning/10" :
                      "text-slate-400 border-slate-700 bg-slate-800/40"
                    )}
                  >
                    <TrendingUp className="w-2.5 h-2.5" />
                    DRIFT {driftScore}
                  </span>
                )}

                <span
                  title={`Friction: ${frictionLabel} — estimated difficulty to get this candidate to move`}
                  className={clsx("text-[10px] font-mono flex items-center gap-1", frictionConfig.color)}
                >
                  <Shield className="w-2.5 h-2.5" />
                  {frictionLabel} FRICTION
                </span>

                {responseProbability !== null && (
                  <span
                    title={`Response probability: ${Math.round(responseProbability * 100)}% — estimated likelihood they reply to outreach`}
                    className={clsx(
                      "text-[10px] font-mono flex items-center gap-1",
                      responseProbability >= 0.6 ? "text-success" :
                      responseProbability >= 0.35 ? "text-warning" :
                      "text-destructive"
                    )}
                  >
                    <MessageCircle className="w-2.5 h-2.5" />
                    {Math.round(responseProbability * 100)}% REPLY
                  </span>
                )}

                <GhostingRiskBadge score={candidate.ghostingRiskScore} />
              </div>
            )}

            {candidate.switchReason && candidate.switchReason !== "No explicit signal" && (
              <div className="p-3 rounded-lg bg-secondary/30 border border-border/30 text-sm text-slate-300 italic border-l-2 border-l-warning/50">
                "{candidate.switchReason}"
              </div>
            )}

            <OutreachRecommendation
              hookType={candidate.hookType}
              bestChannel={candidate.bestChannel}
              candidateType={candidate.candidateType}
              switchReason={candidate.switchReason}
              state={candidate.state}
              compact={false}
              templateName={templateName}
            />
          </div>

          <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-start gap-4 md:w-52 shrink-0">
            <div className="text-center md:text-right w-full">
              <div className="text-xs text-muted-foreground font-medium tracking-wider mb-1 flex items-center md:justify-end gap-1">
                <Zap className="w-3 h-3 text-primary" /> PLACEMENT ENERGY
              </div>
              <div className="text-4xl md:text-5xl font-display font-bold text-white data-number tracking-tighter">
                {candidate.placementEnergy}
              </div>
              <div className={clsx("mt-2 inline-flex px-3 py-1 rounded-full border text-xs font-bold tracking-widest", priorityColor)}>
                {priorityLabel}
              </div>

              {(candidate.replyProb != null || candidate.interestProb != null || candidate.placementProb != null) && (
                <div className="mt-3 w-full space-y-1.5">
                  {[
                    { label: "Reply", value: candidate.replyProb, color: "#14d870" },
                    { label: "Interest", value: candidate.interestProb, color: "#e8c030" },
                    { label: "Placement", value: candidate.placementProb, color: "#6480ff" },
                  ].map(({ label, value, color }) => value != null ? (
                    <div key={label} className="flex items-center gap-1.5">
                      <span className="text-[9px] font-mono text-muted-foreground w-14 text-left shrink-0">{label}</span>
                      <div className="flex-1 h-1 rounded-full bg-secondary">
                        <div className="h-1 rounded-full transition-all duration-500" style={{ width: `${Math.min(value, 100)}%`, background: color }} />
                      </div>
                      <span className="text-[10px] font-mono w-5 text-right" style={{ color }}>{value}</span>
                    </div>
                  ) : null)}
                  <div className="text-[9px] text-muted-foreground/50 font-mono text-right">
                    25% · 35% · 40%
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 w-full max-w-[140px] text-right mt-2">
              {candidate.qualificationScore != null ? (
                candidate.templateScoreDelta != null && candidate.templateScoreDelta !== 0 ? (
                  <div className="flex flex-col items-end gap-0.5 text-xs">
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <BrainCircuit className="w-3 h-3"/>
                      <button
                        onClick={() => setShowScoreBreakdown(v => !v)}
                        className="flex items-center gap-0.5 hover:text-white transition-colors"
                      >
                        Qual
                        {showScoreBreakdown ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                      </button>
                    </div>
                    <span className="font-mono text-white font-bold">{candidate.qualificationScore}</span>
                    <span className={clsx(
                      "text-[10px] font-mono",
                      candidate.templateScoreDelta > 0 ? "text-success" :
                      candidate.templateScoreDelta < 0 ? "text-destructive" : "text-muted-foreground"
                    )}>
                      {candidate.templateScoreDelta > 0 ? "+" : ""}{candidate.templateScoreDelta} tpl
                    </span>
                  </div>
                ) : (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground flex items-center gap-1"><BrainCircuit className="w-3 h-3"/> Qual</span>
                    <span className="font-mono text-white">{candidate.qualificationScore}</span>
                  </div>
                )
              ) : (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground flex items-center gap-1"><BrainCircuit className="w-3 h-3"/> Alpha</span>
                  <span className="font-mono text-white">{(candidate.alphaScore * 100).toFixed(0)}%</span>
                </div>
              )}
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground flex items-center gap-1"><Activity className="w-3 h-3"/> Switch</span>
                <span className="font-mono text-white">{(candidate.switchProbability * 100).toFixed(0)}%</span>
              </div>
              {candidate.confidenceLevel && (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Conf</span>
                  <span className={clsx("font-mono uppercase text-[10px] font-bold",
                    candidate.confidenceLevel === "high" ? "text-success" :
                    candidate.confidenceLevel === "medium" ? "text-warning" : "text-slate-400"
                  )}>{candidate.confidenceLevel}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Score Breakdown Panel */}
        {showScoreBreakdown && candidate.templateScoreDelta != null && (
          <div className="mt-3 p-3 rounded-xl bg-card/50 border border-border/40">
            <div className="flex items-center gap-3 text-xs font-mono mb-2">
              <span className="text-muted-foreground">Base</span>
              <span className="text-white font-bold">
                {Math.round((candidate.qualificationScore ?? 0) - candidate.templateScoreDelta)}
              </span>
              <span className="text-muted-foreground">→</span>
              <span className={clsx("font-bold",
                candidate.templateScoreDelta > 0 ? "text-success" : "text-destructive"
              )}>
                {candidate.templateScoreDelta > 0 ? "+" : ""}{candidate.templateScoreDelta}
              </span>
              <span className="text-muted-foreground">→</span>
              <span className="text-white font-bold">Final {candidate.qualificationScore}</span>
            </div>
            {candidate.templateScoreReasons && candidate.templateScoreReasons.length > 0 && (
              <div className="flex flex-col gap-1">
                {candidate.templateScoreReasons.map((reason, i) => (
                  <span key={i} className="text-[10px] text-muted-foreground font-mono">· {reason}</span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4-Axis Score Breakdown */}
        {(candidate.qualificationScore != null || candidate.activationScore != null) && (
          <div className="mt-3 p-3 rounded-xl bg-card/40 border border-border/30 space-y-1.5">
            <div className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground mb-2">Placement Energy · 4-Axis</div>
            {candidate.qualificationScore != null && (
              <AxisBar label="Qual" value={candidate.qualificationScore} color="#3d5cff" />
            )}
            {(candidate as any).activationScore != null && (
              <AxisBar label="Activ" value={(candidate as any).activationScore} color="#14c8c8" />
            )}
            {(candidate as any).reachabilityScore != null && (
              <AxisBar label="Reach" value={(candidate as any).reachabilityScore} color="#14d870" />
            )}
            {(candidate as any).expectedValueScore != null && (
              <AxisBar label="EV" value={(candidate as any).expectedValueScore} color="#e8c030" />
            )}
          </div>
        )}

        {/* GitHub Signal Layer */}
        {(candidate as any).githubBuildSignal != null && (
          <div className="mt-3 p-3 rounded-xl bg-card/40 border border-border/30 space-y-1.5">
            <div className="flex items-center gap-1.5 mb-2">
              <GitBranch className="w-3 h-3 text-muted-foreground" />
              <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground">GitHub Signal Layer</span>
            </div>
            <GitHubSignalBar label="Build" value={(candidate as any).githubBuildSignal} />
            <GitHubSignalBar label="Reasoning" value={(candidate as any).githubReasoningSignal ?? 0} />
            <GitHubSignalBar label="Taste" value={(candidate as any).githubTasteSignal ?? 0} />
            <GitHubSignalBar label="Momentum" value={(candidate as any).githubMomentumSignal ?? 0} />
            <GitHubSignalBar label="Switch" value={(candidate as any).githubSwitchSignal ?? 0} />
          </div>
        )}

        {candidate.redFlags && candidate.redFlags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {candidate.redFlags.map((flag, i) => (
              <span key={i} className="px-2 py-0.5 rounded text-[10px] bg-warning/5 border border-warning/20 text-warning/80 flex items-center gap-1">
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" /> {flag}
              </span>
            ))}
          </div>
        )}

        <div className="mt-6 pt-4 border-t border-border/30 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-muted-foreground font-mono">
            {candidate.updatedAt ? formatDistanceToNow(new Date(candidate.updatedAt), {addSuffix: true}) : 'Never'}
            {candidate.outcomesCount > 0 && ` · ${candidate.outcomesCount} signals`}
          </div>
          
          <div className="flex gap-2 w-full sm:w-auto flex-wrap">
            <button 
              onClick={() => setReasonPickerAction("parked")}
              disabled={isPending}
              className="px-3 py-2 rounded-lg bg-warning/10 hover:bg-warning/20 border border-warning/30 text-warning text-sm font-medium transition-colors flex items-center gap-1.5"
              title="Park this candidate"
            >
              <PauseCircle className="w-3.5 h-3.5" /> Park
            </button>
            <button 
              onClick={() => setReasonPickerAction("rejected")}
              disabled={isPending}
              className="px-3 py-2 rounded-lg bg-destructive/10 hover:bg-destructive/20 border border-destructive/30 text-destructive text-sm font-medium transition-colors flex items-center gap-1.5"
              title="Reject this candidate"
            >
              <XCircle className="w-3.5 h-3.5" /> Reject
            </button>
            <button 
              onClick={() => onLogOutcome(candidate)}
              className="flex-1 sm:flex-none px-3 py-2 rounded-lg bg-secondary hover:bg-secondary/80 border border-border/50 text-sm font-medium transition-colors"
            >
              Log Outcome
            </button>
            <button
              onClick={() => onGenerateMessage(candidate)}
              className="flex-1 sm:flex-none px-3 py-2 rounded-lg bg-primary/15 hover:bg-primary/25 border border-primary/30 text-primary text-sm font-medium transition-all flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" /> Write Message
            </button>
          </div>
        </div>

        <CandidateTimeline candidateId={candidate.id} />

        {(candidate.clusterIds?.length ?? 0) > 0 && (
          <ConnectedTalent
            candidateId={candidate.id}
            clusterCount={candidate.clusterIds?.length}
          />
        )}
      </div>

      {reasonPickerAction && (
        <ReasonPicker
          action={reasonPickerAction}
          candidateName={candidate.fullName || candidate.username}
          onConfirm={handleReasonConfirm}
          onCancel={() => setReasonPickerAction(null)}
          loading={isPending}
        />
      )}
    </>
  );
}
