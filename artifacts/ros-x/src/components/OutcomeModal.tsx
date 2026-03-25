import { X, CheckCircle, Calendar, XCircle, Clock, MessageSquare, Briefcase, Frown, Ban } from "lucide-react";
import { useLogOutcome } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";

type OutcomeModalProps = {
  candidateId: number;
  candidateName: string;
  onClose: () => void;
};

const OUTCOMES = [
  { type: "interested", label: "Interested", icon: CheckCircle, color: "text-success", bg: "bg-success/10 border-success/20 hover:bg-success/20" },
  { type: "booked", label: "Meeting Booked", icon: Calendar, color: "text-primary", bg: "bg-primary/10 border-primary/20 hover:bg-primary/20" },
  { type: "placed", label: "Placed", icon: Briefcase, color: "text-purple-400", bg: "bg-purple-500/10 border-purple-500/20 hover:bg-purple-500/20" },
  { type: "no_reply", label: "No Reply", icon: MessageSquare, color: "text-muted-foreground", bg: "bg-secondary border-border hover:bg-secondary/80" },
  { type: "not_now", label: "Not Now", icon: Clock, color: "text-warning", bg: "bg-warning/10 border-warning/20 hover:bg-warning/20" },
  { type: "wrong_timing", label: "Wrong Timing", icon: Frown, color: "text-warning", bg: "bg-warning/10 border-warning/20 hover:bg-warning/20" },
  { type: "wrong_hook", label: "Wrong Hook", icon: XCircle, color: "text-destructive", bg: "bg-destructive/10 border-destructive/20 hover:bg-destructive/20" },
  { type: "comp_mismatch", label: "Comp Mismatch", icon: Ban, color: "text-destructive", bg: "bg-destructive/10 border-destructive/20 hover:bg-destructive/20" },
  { type: "process_too_slow", label: "Process Too Slow", icon: Clock, color: "text-destructive", bg: "bg-destructive/10 border-destructive/20 hover:bg-destructive/20" },
] as const;

export function OutcomeModal({ candidateId, candidateName, onClose }: OutcomeModalProps) {
  const queryClient = useQueryClient();
  const logMutation = useLogOutcome();

  const handleLog = (type: any) => {
    logMutation.mutate(
      { id: candidateId, data: { outcomeType: type } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
          queryClient.invalidateQueries({ queryKey: ["/api/intel/stats"] });
          onClose();
        }
      }
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-card border border-border/50 rounded-2xl w-full max-w-xl shadow-2xl shadow-black overflow-hidden transform animate-slide-up">
        <div className="flex items-center justify-between p-6 border-b border-border/50 bg-secondary/20">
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

        <div className="p-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {OUTCOMES.map((outcome) => {
              const Icon = outcome.icon;
              return (
                <button
                  key={outcome.type}
                  onClick={() => handleLog(outcome.type)}
                  disabled={logMutation.isPending}
                  className={clsx(
                    "flex flex-col items-center justify-center gap-3 p-4 rounded-xl border transition-all duration-200",
                    outcome.bg,
                    logMutation.isPending && "opacity-50 cursor-not-allowed"
                  )}
                >
                  <Icon className={clsx("w-6 h-6", outcome.color)} />
                  <span className="text-xs font-medium text-center">{outcome.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
