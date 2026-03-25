import { User, MapPin, Zap, Activity, BrainCircuit, Crosshair, ChevronRight } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { clsx } from "clsx";
import type { Candidate } from "@workspace/api-client-react";

type Props = {
  candidate: Candidate;
  onLogOutcome: (candidate: Candidate) => void;
  index: number;
};

export function CandidateCard({ candidate, onLogOutcome, index }: Props) {
  // Determine Priority Label based on score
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

  // State Badge colors
  const stateColors: Record<string, string> = {
    STABLE: "bg-slate-800 text-slate-300 border-slate-700",
    OPENING: "bg-blue-900/40 text-blue-300 border-blue-800",
    SWITCHING: "bg-warning/20 text-warning border-warning/40",
    URGENT: "bg-destructive/20 text-destructive border-destructive/40 animate-pulse",
  };

  return (
    <div 
      className="glass-panel rounded-2xl p-5 md:p-6 transition-all duration-300 hover:shadow-[0_8px_30px_rgba(0,0,0,0.5)] hover:border-border group relative"
      style={{ animationDelay: `${index * 0.05}s` }}
    >
      {/* Priority Glow top edge */}
      <div className={clsx("absolute top-0 left-8 right-8 h-[1px] rounded-full blur-[2px]", priorityColor.split(' ')[0].replace('text-', 'bg-'))} />

      <div className="flex flex-col md:flex-row justify-between gap-6">
        
        {/* Left Col: Identity & Context */}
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

          {candidate.switchReason && (
            <div className="p-3 rounded-lg bg-secondary/30 border border-border/30 text-sm text-slate-300 italic border-l-2 border-l-warning/50">
              "{candidate.switchReason}"
            </div>
          )}
        </div>

        {/* Right Col: Scoring Engine */}
        <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-start gap-4 md:w-48 shrink-0">
          
          {/* Main PE Score */}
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

          {/* Sub-scores Grid */}
          <div className="grid grid-cols-1 gap-2 w-full max-w-[140px] text-right mt-2">
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground flex items-center gap-1"><BrainCircuit className="w-3 h-3"/> Alpha</span>
              <span className="font-mono text-white">{(candidate.alphaScore * 100).toFixed(0)}%</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-muted-foreground flex items-center gap-1"><Activity className="w-3 h-3"/> Switch</span>
              <span className="font-mono text-white">{(candidate.switchProbability * 100).toFixed(0)}%</span>
            </div>
          </div>

        </div>
      </div>

      {/* Footer Actions */}
      <div className="mt-6 pt-4 border-t border-border/30 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-muted-foreground font-mono">
          Last active: {candidate.updatedAt ? formatDistanceToNow(new Date(candidate.updatedAt), {addSuffix: true}) : 'Never'}
          {candidate.outcomesCount > 0 && ` • ${candidate.outcomesCount} signals`}
        </div>
        
        <div className="flex gap-3 w-full sm:w-auto">
          <button 
            onClick={() => onLogOutcome(candidate)}
            className="flex-1 sm:flex-none px-4 py-2 rounded-lg bg-secondary hover:bg-secondary/80 border border-border/50 text-sm font-medium transition-colors"
          >
            Log Outcome
          </button>
          <button className="flex-1 sm:flex-none px-4 py-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-bold shadow-[0_0_15px_rgba(0,229,255,0.2)] hover:shadow-[0_0_20px_rgba(0,229,255,0.4)] transition-all flex items-center justify-center gap-2">
            Engage <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
