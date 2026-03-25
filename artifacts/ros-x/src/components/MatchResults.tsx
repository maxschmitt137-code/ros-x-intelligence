import { Link } from "wouter";
import { ArrowLeft, Loader2, AlertCircle, Trophy, Zap, Target } from "lucide-react";
import { clsx } from "clsx";
import type { Job, MatchResult } from "@/pages/Jobs";

interface MatchResultsProps {
  job: Job;
  results: MatchResult[];
  isLoading: boolean;
  error: string | null;
  onBack: () => void;
}

const ACTION_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  "CONTACT NOW": { bg: "bg-success/20", text: "text-success", border: "border-success/30" },
  "WARM UP": { bg: "bg-warning/20", text: "text-warning", border: "border-warning/30" },
  "PARK": { bg: "bg-secondary", text: "text-muted-foreground", border: "border-border/40" },
  "NOT WORTH": { bg: "bg-destructive/20", text: "text-destructive", border: "border-destructive/30" },
};

const STATE_COLORS: Record<string, string> = {
  URGENT: "text-destructive",
  SWITCHING: "text-warning",
  OPENING: "text-primary",
  STABLE: "text-muted-foreground",
};

function ScoreBar({ value, label, color }: { value: number; label: string; color: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2 text-[10px] font-mono">
      <span className="text-muted-foreground w-20 shrink-0">{label}</span>
      <div className="flex-1 h-1 rounded-full bg-secondary">
        <div className={clsx("h-1 rounded-full", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-white w-7 text-right">{pct}%</span>
    </div>
  );
}

function MatchCard({ result, rank }: { result: MatchResult; rank: number }) {
  const style = ACTION_STYLES[result.recommendedAction] ?? ACTION_STYLES["PARK"]!;
  const score = Math.round(result.finalMatchScore * 100);
  const scoreColor = score >= 70 ? "text-success" : score >= 50 ? "text-warning" : "text-muted-foreground";

  return (
    <div className={clsx(
      "glass-panel p-5 rounded-2xl border transition-all",
      rank === 1 ? "border-primary/30 bg-primary/5" : "border-border/30"
    )}>
      <div className="flex items-start gap-4 mb-3">
        <div className={clsx(
          "w-8 h-8 rounded-xl flex items-center justify-center text-sm font-display font-bold shrink-0",
          rank === 1 ? "bg-primary text-black" : "bg-secondary text-muted-foreground"
        )}>
          {rank === 1 ? <Trophy className="w-4 h-4" /> : rank}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href={`/candidates/${result.candidateId}`} className="font-display font-semibold text-white hover:text-primary transition-colors">
              {result.candidateName}
            </Link>
            {result.state && (
              <span className={clsx("text-[10px] font-mono font-bold", STATE_COLORS[result.state] ?? "text-muted-foreground")}>
                {result.state}
              </span>
            )}
            {result.candidateType && (
              <span className="text-[10px] font-mono text-muted-foreground border border-border/40 rounded px-1.5 py-0.5">
                {result.candidateType}
              </span>
            )}
          </div>
          {result.location && <div className="text-xs text-muted-foreground mt-0.5">{result.location}</div>}
        </div>
        <div className="text-right shrink-0">
          <div className={clsx("text-2xl font-display font-bold", scoreColor)}>{score}%</div>
          <div className="text-[10px] font-mono text-muted-foreground">match</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 mb-3">
        <ScoreBar value={result.stackFit} label="stack fit" color="bg-primary" />
        <ScoreBar value={result.timingFit} label="timing" color="bg-warning" />
        <ScoreBar value={result.closeProbability} label="close prob" color="bg-success" />
        <ScoreBar value={result.reachability} label="reachability" color="bg-purple-400" />
      </div>

      {result.stack.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {result.stack.slice(0, 6).map((t) => (
            <span key={t} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
              {t}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 mb-3">
        {result.whyMatch.map((w, i) => (
          <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-success/10 text-success border border-success/20">
            ✓ {w}
          </span>
        ))}
        {result.whyNot.map((w, i) => (
          <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-destructive/10 text-destructive border border-destructive/20">
            ✗ {w}
          </span>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 mb-3">
        <span className={clsx("px-2.5 py-1 rounded-lg border text-xs font-mono font-bold", style.bg, style.text, style.border)}>
          {result.recommendedAction}
        </span>
        <div className="flex items-center gap-4 text-xs font-mono text-right">
          <div>
            <div className="text-muted-foreground">Est. Fee</div>
            <div className="text-white font-bold">€{result.estimatedFee.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-muted-foreground">Exp. Value</div>
            <div className={clsx("font-bold", result.expectedValue > 0 ? "text-success" : "text-muted-foreground")}>
              €{result.expectedValue.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {result.outreachHook && (
        <div className="p-3 rounded-xl bg-card/50 border border-border/30 text-xs text-muted-foreground italic">
          <span className="not-italic text-primary font-mono text-[10px] font-bold uppercase mr-1">Hook:</span>
          {result.outreachHook}
        </div>
      )}

      <div className="flex gap-2 mt-3 pt-3 border-t border-border/20">
        <button className="flex-1 py-2 text-xs font-semibold rounded-xl bg-primary/10 border border-primary/20 text-primary hover:bg-primary/20 transition-colors">
          Save to Pipeline
        </button>
        <button className="flex-1 py-2 text-xs font-semibold rounded-xl bg-card border border-border/50 text-muted-foreground hover:text-white hover:border-border transition-colors">
          Generate Outreach
        </button>
        <button className="px-4 py-2 text-xs font-semibold rounded-xl bg-card border border-border/50 text-muted-foreground hover:text-destructive hover:border-destructive/30 transition-colors">
          Skip
        </button>
      </div>
    </div>
  );
}

export function MatchResults({ job, results, isLoading, error, onBack }: MatchResultsProps) {
  const totalExpectedValue = results.reduce((s, r) => s + r.expectedValue, 0);
  const avgScore = results.length > 0
    ? Math.round((results.reduce((s, r) => s + r.finalMatchScore, 0) / results.length) * 100)
    : 0;
  const contactNowCount = results.filter((r) => r.recommendedAction === "CONTACT NOW").length;

  return (
    <div className="max-w-5xl mx-auto pb-12 space-y-6">
      <div className="flex items-center gap-4">
        <button
          onClick={onBack}
          className="p-2.5 rounded-xl border border-border/50 hover:bg-secondary/50 text-muted-foreground hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Zap className="w-6 h-6 text-primary" />
            Match Results
          </h1>
          <p className="text-muted-foreground text-sm">
            {job.title} at {job.company} — ranked candidates by fit score
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-24 gap-4">
          <Loader2 className="w-10 h-10 text-primary animate-spin" />
          <div className="text-white font-display">Running match engine...</div>
          <div className="text-muted-foreground text-sm">Scoring all active candidates across 7 dimensions</div>
        </div>
      ) : error ? (
        <div className="flex items-center gap-3 p-5 bg-destructive/10 border border-destructive/20 rounded-2xl text-destructive">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : results.length === 0 ? (
        <div className="p-16 text-center bg-card/30 border border-border/30 border-dashed rounded-2xl">
          <Target className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-40" />
          <h3 className="text-lg font-medium text-white mb-1">No active candidates to match</h3>
          <p className="text-muted-foreground text-sm">Add candidates to the active pipeline first, then re-run matching.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: "Candidates Ranked", value: results.length, color: "text-primary" },
              { label: "Contact Now", value: contactNowCount, color: "text-success" },
              { label: "Avg Match Score", value: `${avgScore}%`, color: avgScore >= 60 ? "text-success" : "text-warning" },
            ].map((stat) => (
              <div key={stat.label} className="glass-panel p-4 rounded-2xl text-center">
                <div className={clsx("text-3xl font-display font-bold", stat.color)}>{stat.value}</div>
                <div className="text-xs font-mono text-muted-foreground mt-1">{stat.label}</div>
              </div>
            ))}
          </div>

          {totalExpectedValue > 0 && (
            <div className="glass-panel p-4 rounded-2xl border border-success/20 bg-success/5 flex items-center justify-between">
              <div className="text-sm text-muted-foreground">Total Expected Placement Value from top {results.length} matches</div>
              <div className="text-2xl font-display font-bold text-success">€{totalExpectedValue.toLocaleString()}</div>
            </div>
          )}

          <div className="space-y-4">
            {results.map((result, idx) => (
              <div key={result.matchId} className="animate-slide-up" style={{ animationDelay: `${idx * 0.04}s`, opacity: 0, animationFillMode: "forwards" }}>
                <MatchCard result={result} rank={idx + 1} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
