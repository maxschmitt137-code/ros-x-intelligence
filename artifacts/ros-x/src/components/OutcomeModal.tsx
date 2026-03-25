import { X, CheckCircle, Calendar, XCircle, Clock, MessageSquare, Briefcase, Frown, Ban, Reply, Phone, ThumbsDown } from "lucide-react";
import { useLogOutcome, LogOutcomeInputOutcomeType } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";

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

export function OutcomeModal({ candidateId, candidateName, querySource, roleTemplateId, hookUsed, channel, onClose }: OutcomeModalProps) {
  const queryClient = useQueryClient();
  const logMutation = useLogOutcome();

  const handleLog = (type: LogOutcomeInputOutcomeType) => {
    logMutation.mutate(
      { id: candidateId, data: { outcomeType: type, querySource: querySource ?? null, roleTemplateId: roleTemplateId ?? null, hookUsed: hookUsed ?? null, channel: channel ?? null } },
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
        </div>
      </div>
    </div>
  );
}
