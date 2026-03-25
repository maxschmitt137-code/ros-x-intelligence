import { useState } from "react";
import { Link } from "wouter";
import { Layout } from "@/components/Layout";
import { useListCandidates, useUpdateCandidateStatus, type Candidate } from "@workspace/api-client-react";
import { ReasonPicker } from "@/components/ReasonPicker";
import { CandidateTimeline } from "@/components/CandidateTimeline";
import { clsx } from "clsx";
import { Activity, Clock, Zap, PauseCircle, XCircle, Ghost } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

const COLUMNS = [
  { id: "URGENT", label: "Urgent Action", color: "text-destructive", border: "border-destructive/30", bg: "bg-destructive/5" },
  { id: "SWITCHING", label: "Switching", color: "text-warning", border: "border-warning/30", bg: "bg-warning/5" },
  { id: "OPENING", label: "Opening Up", color: "text-primary", border: "border-primary/30", bg: "bg-primary/5" },
  { id: "STABLE", label: "Stable/Parked", color: "text-muted-foreground", border: "border-border", bg: "bg-secondary/20" },
];

type PendingAction = { candidate: Candidate; action: "parked" | "rejected" };

export default function Pipeline() {
  const { data: candidates, isLoading } = useListCandidates({ tab: 'pipeline' });
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const queryClient = useQueryClient();
  const { mutate: updateStatus, isPending } = useUpdateCandidateStatus();

  if (isLoading) {
    return (
      <Layout>
        <div className="h-full flex items-center justify-center">
          <Activity className="w-8 h-8 text-primary animate-pulse" />
        </div>
      </Layout>
    );
  }

  const grouped = candidates?.reduce((acc, candidate) => {
    const state = candidate.state;
    if (!acc[state]) acc[state] = [];
    acc[state].push(candidate);
    return acc;
  }, {} as Record<string, typeof candidates>) || {};

  function handleReasonConfirm(reason: string) {
    if (!pendingAction) return;
    updateStatus(
      { id: pendingAction.candidate.id, data: { feedStatus: pendingAction.action, reason } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
          setPendingAction(null);
        },
      }
    );
  }

  return (
    <Layout>
      <div className="h-full flex flex-col pb-4">
        <div className="mb-6">
          <h1 className="text-3xl font-display font-bold text-white mb-2">Pipeline View</h1>
          <p className="text-muted-foreground">Candidates categorized by current market state.</p>
        </div>

        <div className="flex-1 flex gap-4 overflow-x-auto pb-4 snap-x">
          {COLUMNS.map(col => {
            const columnCandidates = grouped[col.id] || [];
            
            return (
              <div key={col.id} className="min-w-[300px] w-[320px] flex-shrink-0 flex flex-col snap-start">
                <div className={clsx("p-3 rounded-t-xl border-t border-x mb-[-1px] flex justify-between items-center", col.border, col.bg)}>
                  <h3 className={clsx("font-display font-bold text-sm tracking-wide uppercase", col.color)}>
                    {col.label}
                  </h3>
                  <span className={clsx("text-xs font-mono px-2 py-0.5 rounded-full bg-background border", col.border, col.color)}>
                    {columnCandidates.length}
                  </span>
                </div>
                
                <div className={clsx("flex-1 rounded-b-xl border bg-card/30 p-3 overflow-y-auto space-y-3 custom-scrollbar", col.border)}>
                  {columnCandidates.map((candidate, idx) => (
                    <div 
                      key={candidate.id} 
                      className="bg-card border border-border/60 rounded-xl p-4 shadow-lg hover:border-primary/50 transition-colors animate-fade-in"
                      style={{ animationDelay: `${idx * 0.05}s` }}
                    >
                      <div className="flex justify-between items-start mb-2">
                        <Link
                          href={`/candidates/${candidate.id}`}
                          className="font-bold text-sm text-white hover:text-primary transition-colors truncate pr-2"
                        >
                          {candidate.fullName || candidate.username}
                        </Link>
                        <div className="shrink-0 flex items-center gap-1 text-primary text-xs font-mono bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                          <Zap className="w-3 h-3" />
                          {candidate.placementEnergy}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground mb-2 truncate">{candidate.role || "Unknown Role"}</p>

                      {(candidate.ghostingRiskScore ?? 0) >= 40 && (
                        <div className={clsx(
                          "flex items-center gap-1 text-[10px] font-bold border px-2 py-0.5 rounded mb-2 w-fit",
                          (candidate.ghostingRiskScore ?? 0) >= 70
                            ? "text-destructive border-destructive/30 bg-destructive/10"
                            : "text-warning border-warning/30 bg-warning/10"
                        )}>
                          <Ghost className="w-3 h-3" />
                          {(candidate.ghostingRiskScore ?? 0) >= 70 ? "HIGH" : "ELEVATED"} GHOST RISK {candidate.ghostingRiskScore}
                        </div>
                      )}
                      
                      <div className="flex justify-between items-center text-[10px] text-muted-foreground font-mono pt-2 border-t border-border/40 mb-3">
                        <span className="flex items-center gap-1"><Activity className="w-3 h-3"/> {(candidate.switchProbability*100).toFixed(0)}%</span>
                        <span className="flex items-center gap-1"><Clock className="w-3 h-3"/> {candidate.windowDecay ? `${candidate.windowDecay}d` : '--'}</span>
                      </div>

                      <div className="flex gap-1.5">
                        <button
                          onClick={() => setPendingAction({ candidate, action: "parked" })}
                          disabled={isPending}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg border border-warning/30 bg-warning/10 hover:bg-warning/20 text-warning text-[10px] font-semibold transition-colors"
                        >
                          <PauseCircle className="w-3 h-3" /> Park
                        </button>
                        <button
                          onClick={() => setPendingAction({ candidate, action: "rejected" })}
                          disabled={isPending}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg border border-destructive/30 bg-destructive/10 hover:bg-destructive/20 text-destructive text-[10px] font-semibold transition-colors"
                        >
                          <XCircle className="w-3 h-3" /> Reject
                        </button>
                      </div>

                      <CandidateTimeline candidateId={candidate.id} />
                    </div>
                  ))}
                  
                  {columnCandidates.length === 0 && (
                    <div className="h-32 flex flex-col items-center justify-center text-muted-foreground/50 border border-dashed border-border/50 rounded-xl">
                      <p className="text-sm">No targets</p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {pendingAction && (
        <ReasonPicker
          action={pendingAction.action}
          candidateName={pendingAction.candidate.fullName || pendingAction.candidate.username}
          onConfirm={handleReasonConfirm}
          onCancel={() => setPendingAction(null)}
          loading={isPending}
        />
      )}
    </Layout>
  );
}
