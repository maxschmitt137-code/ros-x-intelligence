import { useState } from "react";
import { Zap, Sparkles, ChevronRight, Calendar, Ghost, ChevronDown, ChevronUp, Lightbulb } from "lucide-react";
import { clsx } from "clsx";
import { Link } from "wouter";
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

const GHOSTING_INTERVENTIONS: Record<string, string> = {
  comp_mismatch_signal: "Address comp gap proactively in next message or validate the expectation",
  process_length_breach: "Request a firm decision timeline from the hiring manager",
  silence_after_positive: "Send a value-add message (not a follow-up ping), reference the conversation and offer something new",
  shorter_replies: "Shift to a warmer channel (WhatsApp if available, phone call)",
  repeated_reschedules: "Send a lighter CTA — propose async video call or 15-min intro instead",
};

function GhostingAlertRow({ candidate, onGenerateMessage }: { candidate: Candidate; onGenerateMessage: (c: Candidate) => void }) {
  const [expanded, setExpanded] = useState(false);
  const score = candidate.ghostingRiskScore ?? 0;
  const isHigh = score >= 70;

  return (
    <div className={clsx(
      "px-6 py-4 border-l-2 transition-colors",
      isHigh ? "border-l-destructive/60 bg-destructive/5 hover:bg-destructive/10" : "border-l-warning/50 bg-warning/5 hover:bg-warning/10"
    )}>
      <div className="flex items-center gap-4">
        <Ghost className={clsx("w-4 h-4 shrink-0", isHigh ? "text-destructive" : "text-warning")} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
            <Link href={`/candidates/${candidate.id}`}>
              <span className="font-semibold text-white text-sm hover:text-primary transition-colors cursor-pointer">{candidate.fullName ?? candidate.username}</span>
            </Link>
            <span className={clsx(
              "text-[10px] font-bold border px-1.5 py-px rounded tracking-wide",
              isHigh ? "text-destructive border-destructive/30 bg-destructive/10" : "text-warning border-warning/30 bg-warning/10"
            )}>
              {isHigh ? "HIGH" : "ELEVATED"} GHOST RISK {score}
            </span>
            <span className={clsx("text-[10px] font-bold", stateColors[candidate.state] ?? stateColors.STABLE)}>
              {candidate.state}
            </span>
          </div>
          <p className="text-xs text-muted-foreground truncate">{candidate.role ?? "Developer"}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-[10px] text-muted-foreground hover:text-white flex items-center gap-1 transition-colors"
          >
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            Signals
          </button>
          <button
            onClick={() => onGenerateMessage(candidate)}
            className={clsx(
              "flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
              isHigh
                ? "bg-destructive/15 border-destructive/30 text-destructive hover:bg-destructive/25"
                : "bg-warning/15 border-warning/30 text-warning hover:bg-warning/25"
            )}
          >
            <Sparkles className="w-3 h-3" /> Intervene
          </button>
          <ChevronRight className="w-4 h-4 text-muted-foreground/30" />
        </div>
      </div>

      {expanded && (
        <div className="mt-3 ml-8 space-y-2">
          {Object.entries(GHOSTING_INTERVENTIONS).slice(0, 2).map(([type, intervention]) => (
            <div key={type} className="flex items-start gap-1.5 text-xs text-warning/80">
              <Lightbulb className="w-3 h-3 shrink-0 mt-0.5 text-warning/60" />
              <span className="italic">{intervention}</span>
            </div>
          ))}
          <p className="text-[10px] text-muted-foreground mt-1">
            View full signal breakdown in the candidate profile.
          </p>
        </div>
      )}
    </div>
  );
}

export function DailyBrief({ candidates, onGenerateMessage, onLogOutcome }: Props) {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const brief = candidates
    .filter(c => c.outreachPriority >= 0.55)
    .sort((a, b) => b.placementEnergy - a.placementEnergy)
    .slice(0, 5);

  const highRiskCandidates = candidates
    .filter(c => (c.ghostingRiskScore ?? 0) >= 70)
    .sort((a, b) => (b.ghostingRiskScore ?? 0) - (a.ghostingRiskScore ?? 0))
    .slice(0, 3);

  if (brief.length === 0 && highRiskCandidates.length === 0) return null;

  return (
    <>
      {highRiskCandidates.length > 0 && (
        <div className="glass-panel rounded-2xl overflow-hidden mb-4 border border-destructive/30">
          <div className="px-6 py-3 border-b border-destructive/20 flex items-center justify-between bg-destructive/5">
            <div className="flex items-center gap-2">
              <Ghost className="w-4 h-4 text-destructive" />
              <h2 className="font-display font-bold text-white text-sm">Ghosting Risk Alerts</h2>
              <span className="text-[10px] font-mono text-destructive/80">{highRiskCandidates.length} HIGH-RISK candidate{highRiskCandidates.length !== 1 ? "s" : ""}</span>
            </div>
            <span className="text-[10px] font-mono text-muted-foreground px-2 py-1 bg-secondary/50 rounded-lg border border-border/40">
              INTERVENTION NEEDED
            </span>
          </div>
          <div className="divide-y divide-destructive/10">
            {highRiskCandidates.map((c) => (
              <GhostingAlertRow key={c.id} candidate={c} onGenerateMessage={onGenerateMessage} />
            ))}
          </div>
        </div>
      )}

      {brief.length > 0 && (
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
                      {(c.ghostingRiskScore ?? 0) >= 40 && (
                        <span className={clsx(
                          "text-[10px] font-bold border px-1.5 py-px rounded flex items-center gap-1",
                          (c.ghostingRiskScore ?? 0) >= 70
                            ? "text-destructive border-destructive/30 bg-destructive/10"
                            : "text-warning border-warning/30 bg-warning/10"
                        )}>
                          <Ghost className="w-2.5 h-2.5" />
                          {(c.ghostingRiskScore ?? 0) >= 70 ? "HIGH" : "ELEVATED"}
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
      )}
    </>
  );
}
