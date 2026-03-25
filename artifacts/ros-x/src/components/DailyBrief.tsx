import { useState } from "react";
import { Zap, Sparkles, ChevronRight, Calendar } from "lucide-react";
import { clsx } from "clsx";
import type { Candidate } from "@workspace/api-client-react";

type Props = {
  candidates: Candidate[];
  onGenerateMessage: (c: Candidate) => void;
  onLogOutcome: (c: Candidate) => void;
};

const stateColors: Record<string, string> = {
  STABLE: "text-slate-400",
  OPENING: "text-blue-400",
  SWITCHING: "text-yellow-400",
  URGENT: "text-red-400",
};

const HOOK_SHORT: Record<string, string> = {
  direct_job_pitch: "Direct",
  distribution_fix: "Distribution",
  trajectory: "Trajectory",
  work_recognition: "Work Rec.",
  soft_curiosity: "Curiosity",
  market_insight: "Market Ins.",
};

export function DailyBrief({ candidates, onGenerateMessage, onLogOutcome }: Props) {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  // Top candidates: CONTACT NOW first, then THIS WEEK, sorted by PE
  const brief = candidates
    .filter(c => c.outreachPriority >= 0.55)
    .sort((a, b) => b.placementEnergy - a.placementEnergy)
    .slice(0, 5);

  if (brief.length === 0) return null;

  return (
    <div className="glass-panel rounded-2xl overflow-hidden mb-8">
      <div className="px-6 py-4 border-b border-border/40 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center">
            <Calendar className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h2 className="font-display font-bold text-white text-base">Today's Brief</h2>
            <p className="text-xs text-muted-foreground">{today} · {brief.length} targets ready for outreach</p>
          </div>
        </div>
        <div className="text-xs font-mono text-muted-foreground px-2 py-1 bg-secondary/50 rounded-lg border border-border/40">
          CONTACT NOW + THIS WEEK
        </div>
      </div>

      <div className="divide-y divide-border/30">
        {brief.map((c, i) => {
          const isContactNow = c.outreachPriority >= 0.70;
          return (
            <div key={c.id} className="flex items-center gap-4 px-6 py-4 hover:bg-secondary/20 transition-colors group">
              <div className="w-6 text-center text-sm font-mono text-muted-foreground shrink-0">
                {i + 1}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="font-semibold text-white text-sm truncate">{c.fullName ?? c.username}</span>
                  <span className={clsx("text-[10px] font-bold", stateColors[c.state] ?? stateColors.STABLE)}>
                    {c.state}
                  </span>
                  {isContactNow && (
                    <span className="text-[10px] font-bold text-green-400 border border-green-400/30 px-1.5 py-px rounded-full bg-green-400/10">
                      CONTACT NOW
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="truncate">{c.role ?? "Developer"}</span>
                  {c.location && <span className="hidden sm:inline truncate">📍 {c.location}</span>}
                  {c.bestChannel && <span className="font-mono">{c.bestChannel}</span>}
                  {c.hookType && <span className="text-primary font-mono">{HOOK_SHORT[c.hookType] ?? c.hookType}</span>}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right hidden sm:block">
                  <div className="flex items-center gap-1 justify-end">
                    <Zap className="w-3 h-3 text-primary" />
                    <span className="text-xl font-display font-bold text-white">{c.placementEnergy}</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground font-mono">PE SCORE</div>
                </div>

                <div className="flex gap-1.5">
                  <button
                    onClick={() => onLogOutcome(c)}
                    className="px-2.5 py-1.5 rounded-lg bg-secondary/60 border border-border/40 text-xs text-muted-foreground hover:text-white transition-colors"
                  >
                    Log
                  </button>
                  <button
                    onClick={() => onGenerateMessage(c)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary/15 border border-primary/30 text-primary text-xs font-medium hover:bg-primary/25 transition-all"
                  >
                    <Sparkles className="w-3 h-3" /> Write
                  </button>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
