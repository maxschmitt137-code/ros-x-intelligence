import { useState } from "react";
import { X, CheckCircle, Calendar, XCircle, Clock, MessageSquare, Briefcase, Frown, Ban, Reply, Phone, ThumbsDown, ChevronDown, ChevronUp, Settings2 } from "lucide-react";
import { useLogOutcome, LogOutcomeInputOutcomeType } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";

type DecisionSource = "system_default" | "template_override" | "operator_override";

type OutcomeModalProps = {
  candidateId: number;
  candidateName: string;
  querySource?: string | null;
  roleTemplateId?: number | null;
  hookUsed?: string | null;
  channel?: string | null;
  onClose: () => void;
};

const OUTCOMES = [
  { type: "replied", label: "Replied", icon: Reply, color: "text-primary", bg: "bg-primary/10 border-primary/20 hover:bg-primary/20", group: "positive" },
  { type: "interested", label: "Interested", icon: CheckCircle, color: "text-success", bg: "bg-success/10 border-success/20 hover:bg-success/20", group: "positive" },
  { type: "call_booked", label: "Call Booked", icon: Phone, color: "text-success", bg: "bg-success/10 border-success/20 hover:bg-success/20", group: "positive" },
  { type: "booked", label: "Meeting Booked", icon: Calendar, color: "text-primary", bg: "bg-primary/10 border-primary/20 hover:bg-primary/20", group: "positive" },
  { type: "placed", label: "Placed", icon: Briefcase, color: "text-purple-400", bg: "bg-purple-500/10 border-purple-500/20 hover:bg-purple-500/20", group: "positive" },
  { type: "no_reply", label: "No Reply", icon: MessageSquare, color: "text-muted-foreground", bg: "bg-secondary border-border hover:bg-secondary/80", group: "neutral" },
  { type: "not_now", label: "Not Now", icon: Clock, color: "text-warning", bg: "bg-warning/10 border-warning/20 hover:bg-warning/20", group: "neutral" },
  { type: "rejected_by_candidate", label: "Rejected by Candidate", icon: ThumbsDown, color: "text-warning", bg: "bg-warning/10 border-warning/20 hover:bg-warning/20", group: "neutral" },
  { type: "wrong_timing", label: "Wrong Timing", icon: Frown, color: "text-warning", bg: "bg-warning/10 border-warning/20 hover:bg-warning/20", group: "failure" },
  { type: "wrong_hook", label: "Wrong Hook", icon: XCircle, color: "text-destructive", bg: "bg-destructive/10 border-destructive/20 hover:bg-destructive/20", group: "failure" },
  { type: "comp_mismatch", label: "Comp Mismatch", icon: Ban, color: "text-destructive", bg: "bg-destructive/10 border-destructive/20 hover:bg-destructive/20", group: "failure" },
  { type: "process_too_slow", label: "Process Too Slow", icon: Clock, color: "text-destructive", bg: "bg-destructive/10 border-destructive/20 hover:bg-destructive/20", group: "failure" },
] as const;

const DECISION_SOURCE_OPTIONS: { value: DecisionSource; label: string; description: string }[] = [
  { value: "system_default", label: "System Default", description: "Hook/channel chosen by scoring algorithm" },
  { value: "template_override", label: "Template Override", description: "Hook/channel driven by role template" },
  { value: "operator_override", label: "Operator Override", description: "You manually chose the hook/channel" },
];

export function OutcomeModal({ candidateId, candidateName, querySource, roleTemplateId, hookUsed, channel, onClose }: OutcomeModalProps) {
  const queryClient = useQueryClient();
  const logMutation = useLogOutcome();
  const [showDecisionOverride, setShowDecisionOverride] = useState(false);
  const inferredDecisionSource: DecisionSource = roleTemplateId ? "template_override" : "system_default";
  const [decisionSource, setDecisionSource] = useState<DecisionSource>(inferredDecisionSource);

  const handleLog = (type: LogOutcomeInputOutcomeType) => {
    logMutation.mutate(
      {
        id: candidateId,
        data: {
          outcomeType: type,
          querySource: querySource ?? null,
          roleTemplateId: roleTemplateId ?? null,
          hookUsed: hookUsed ?? null,
          channel: channel ?? null,
          decisionSource,
        }
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
          queryClient.invalidateQueries({ queryKey: ["/api/intel/stats"] });
          onClose();
        }
      }
    );
  };

  const positiveOutcomes = OUTCOMES.filter((o) => o.group === "positive");
  const neutralOutcomes = OUTCOMES.filter((o) => o.group === "neutral");
  const failureOutcomes = OUTCOMES.filter((o) => o.group === "failure");

  const OutcomeGroup = ({ outcomes, label }: { outcomes: readonly (typeof OUTCOMES[number])[]; label: string }) => (
    <div className="mb-4">
      <p className="text-[10px] font-mono uppercase text-muted-foreground mb-2 tracking-wider">{label}</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {outcomes.map((outcome) => {
          const Icon = outcome.icon;
          return (
            <button
              key={outcome.type}
              onClick={() => handleLog(outcome.type)}
              disabled={logMutation.isPending}
              className={clsx(
                "flex flex-col items-center justify-center gap-2 p-3 rounded-xl border transition-all duration-200",
                outcome.bg,
                logMutation.isPending && "opacity-50 cursor-not-allowed"
              )}
            >
              <Icon className={clsx("w-5 h-5", outcome.color)} />
              <span className="text-xs font-medium text-center">{outcome.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-card border border-border/50 rounded-2xl w-full max-w-xl shadow-2xl shadow-black overflow-hidden transform animate-slide-up">
        <div className="flex items-center justify-between p-5 border-b border-border/50 bg-secondary/20">
          <div>
            <h3 className="text-xl font-display font-semibold text-white">Log Outcome</h3>
            <p className="text-sm text-muted-foreground mt-1">Record intel for <span className="text-primary font-medium">{candidateName}</span></p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 rounded-full hover:bg-secondary text-muted-foreground hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5">
          <OutcomeGroup outcomes={positiveOutcomes} label="Positive Signal" />
          <OutcomeGroup outcomes={neutralOutcomes} label="Neutral / No Action" />
          <OutcomeGroup outcomes={failureOutcomes} label="Failure Pattern" />

          {/* Decision Source Override */}
          <div className="mt-2 pt-3 border-t border-border/30">
            <button
              onClick={() => setShowDecisionOverride((v) => !v)}
              className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-muted-foreground hover:text-white transition-colors"
            >
              <Settings2 className="w-3 h-3" />
              Decision Source Override
              <span className={clsx(
                "ml-1 px-1.5 py-0.5 rounded text-[9px] font-bold",
                decisionSource === "system_default" ? "bg-secondary text-muted-foreground" :
                decisionSource === "template_override" ? "bg-primary/10 text-primary border border-primary/20" :
                "bg-warning/10 text-warning border border-warning/20"
              )}>
                {decisionSource.replace("_", " ")}
              </span>
              {showDecisionOverride ? <ChevronUp className="w-3 h-3 ml-auto" /> : <ChevronDown className="w-3 h-3 ml-auto" />}
            </button>
            {showDecisionOverride && (
              <div className="mt-3 grid grid-cols-1 gap-2">
                {DECISION_SOURCE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setDecisionSource(opt.value)}
                    className={clsx(
                      "flex items-start gap-3 p-3 rounded-xl border text-left transition-all",
                      decisionSource === opt.value
                        ? "border-primary/40 bg-primary/10"
                        : "border-border/30 bg-secondary/10 hover:border-border/60"
                    )}
                  >
                    <div className={clsx(
                      "w-2 h-2 rounded-full mt-1 shrink-0",
                      decisionSource === opt.value ? "bg-primary" : "bg-muted-foreground/30"
                    )} />
                    <div>
                      <div className={clsx("text-xs font-medium", decisionSource === opt.value ? "text-primary" : "text-white")}>{opt.label}</div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">{opt.description}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
