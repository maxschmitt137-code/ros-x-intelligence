import { Layout } from "@/components/Layout";
import { useListCandidates } from "@workspace/api-client-react";
import { clsx } from "clsx";
import { Activity, Clock, Zap } from "lucide-react";

const COLUMNS = [
  { id: "URGENT", label: "Urgent Action", color: "text-destructive", border: "border-destructive/30", bg: "bg-destructive/5" },
  { id: "SWITCHING", label: "Switching", color: "text-warning", border: "border-warning/30", bg: "bg-warning/5" },
  { id: "OPENING", label: "Opening Up", color: "text-primary", border: "border-primary/30", bg: "bg-primary/5" },
  { id: "STABLE", label: "Stable/Parked", color: "text-muted-foreground", border: "border-border", bg: "bg-secondary/20" },
];

export default function Pipeline() {
  const { data: candidates, isLoading } = useListCandidates({ tab: 'pipeline' });

  if (isLoading) {
    return (
      <Layout>
        <div className="h-full flex items-center justify-center">
          <Activity className="w-8 h-8 text-primary animate-pulse" />
        </div>
      </Layout>
    );
  }

  // Group candidates by state
  const grouped = candidates?.reduce((acc, candidate) => {
    const state = candidate.state;
    if (!acc[state]) acc[state] = [];
    acc[state].push(candidate);
    return acc;
  }, {} as Record<string, typeof candidates>) || {};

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
                {/* Column Header */}
                <div className={clsx("p-3 rounded-t-xl border-t border-x mb-[-1px] flex justify-between items-center", col.border, col.bg)}>
                  <h3 className={clsx("font-display font-bold text-sm tracking-wide uppercase", col.color)}>
                    {col.label}
                  </h3>
                  <span className={clsx("text-xs font-mono px-2 py-0.5 rounded-full bg-background border", col.border, col.color)}>
                    {columnCandidates.length}
                  </span>
                </div>
                
                {/* Column Body */}
                <div className={clsx("flex-1 rounded-b-xl border bg-card/30 p-3 overflow-y-auto space-y-3 custom-scrollbar", col.border)}>
                  {columnCandidates.map((candidate, idx) => (
                    <div 
                      key={candidate.id} 
                      className="bg-card border border-border/60 rounded-xl p-4 shadow-lg hover:border-primary/50 transition-colors cursor-grab active:cursor-grabbing animate-fade-in"
                      style={{ animationDelay: `${idx * 0.05}s` }}
                    >
                      <div className="flex justify-between items-start mb-2">
                        <h4 className="font-bold text-sm text-white truncate pr-2">
                          {candidate.fullName || candidate.username}
                        </h4>
                        <div className="shrink-0 flex items-center gap-1 text-primary text-xs font-mono bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                          <Zap className="w-3 h-3" />
                          {candidate.placementEnergy}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground mb-3 truncate">{candidate.role || "Unknown Role"}</p>
                      
                      <div className="flex justify-between items-center text-[10px] text-muted-foreground font-mono pt-2 border-t border-border/40">
                        <span className="flex items-center gap-1"><Activity className="w-3 h-3"/> {(candidate.switchProbability*100).toFixed(0)}%</span>
                        <span className="flex items-center gap-1"><Clock className="w-3 h-3"/> {candidate.windowDecay ? `${candidate.windowDecay}d` : '--'}</span>
                      </div>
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
    </Layout>
  );
}
