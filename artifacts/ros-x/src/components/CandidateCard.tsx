import { useState } from "react";
import { User, MapPin, Zap, Activity, BrainCircuit, Crosshair, Sparkles, AlertTriangle, ShieldAlert, PauseCircle, XCircle, ChevronDown, ChevronUp } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { clsx } from "clsx";
import type { Candidate } from "@workspace/api-client-react";
import { useUpdateCandidateStatus } from "@workspace/api-client-react";
import { OutreachRecommendation } from "@/components/OutreachRecommendation";
import { ReasonPicker } from "@/components/ReasonPicker";
import { CandidateTimeline } from "@/components/CandidateTimeline";
import { useQueryClient } from "@tanstack/react-query";

type Props = {
  candidate: Candidate;
  onLogOutcome: (candidate: Candidate) => void;
  onGenerateMessage: (candidate: Candidate) => void;
  index: number;
  templateName?: string | null;
};

export function CandidateCard({ candidate, onLogOutcome, onGenerateMessage, index, templateName }: Props) {
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);
  const [reasonPickerAction, setReasonPickerAction] = useState<"parked" | "rejected" | null>(null);
  const queryClient = useQueryClient();
  const { mutate: updateStatus, isPending } = useUpdateCandidateStatus();

  let priorityLabel = "PARK 90 DAYS";
  let priorityColor = "text-destructive border-destructive/30 bg-destructive/10 shadow-[0_0_10px_rgba(239,68,68,0.2)]";
  
  if (candidate.outreachPriority >= 0.70) {
    priorityLabel = "CONTACT NOW";
    priorityColor = "text-success border-success/30 bg-success/10 shadow-[0_0_15px_rgba(34,197,94,0.3)]";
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
                  <h3 className="text-xl font-display font-bold text-white group-hover:text-primary transition-colors cursor-pointer">
                    {candidate.fullName || candidate.username}
                  </h3>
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

          <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-start gap-4 md:w-48 shrink-0">
            <div className="text-center md:text-right">
              <div className="text-xs text-muted-foreground font-medium tracking-wider mb-1 flex items-center md:justify-end gap-1">
                <Zap className="w-3 h-3 text-primary" /> PLACEMENT ENERGY
              </div>
              <div className="text-4xl md:text-5xl font-display font-bold text-white data-number tracking-tighter">
                {candidate.placementEnergy}
              </div>
              <div className={clsx("mt-2 inline-flex px-3 py-1 rounded-full border text-xs font-bold tracking-widest", priorityColor)}>
                {priorityLabel}
              </div>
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
