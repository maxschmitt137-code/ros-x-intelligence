import { useState, useEffect } from "react";
import { X, Copy, Check, RefreshCw, Sparkles, Send, ChevronDown, ChevronUp, Zap, Info, BarChart3, AlertCircle } from "lucide-react";
import { clsx } from "clsx";
import type { Candidate, GenerateOutreachResponse, BestHookResponse } from "@workspace/api-client-react";

type Props = {
  candidate: Candidate;
  onClose: () => void;
};

const CHANNEL_ICONS: Record<string, string> = {
  "Email": "✉️",
  "Twitter/X": "𝕏",
  "GitHub DM": "🐙",
  "LinkedIn": "💼",
};

const HOOK_LABELS: Record<string, string> = {
  direct_job_pitch: "Direct Pitch",
  distribution_fix: "Distribution Fix",
  trajectory: "Trajectory Play",
  work_recognition: "Work Recognition",
  soft_curiosity: "Soft Curiosity",
  market_insight: "Market Insight",
};

const SIGNAL_LABELS: Record<string, string> = {
  candidate_profile: "Candidate profile",
  hook_selection: "Hook selection",
  state_tone: "Market state tone",
  channel_format: "Channel format",
  opportunity_score: "Opportunity score",
  why_now: "Why-now reasons",
  decision_sentence: "Decision sentence",
  opportunity_hook_angle: "Opportunity hook angle",
  job_role: "Job role title",
  stack_fit: "Stack fit",
  stack_fit_reasons: "Stack-fit reasons",
  urgency_score: "Urgency score",
};

const CONFIDENCE_COLORS = {
  high: "text-green-400 bg-green-500/10 border-green-500/20",
  medium: "text-yellow-400 bg-yellow-500/10 border-yellow-500/20",
  low: "text-slate-400 bg-slate-500/10 border-slate-500/20",
};

export function MessageModal({ candidate, onClose }: Props) {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [responseData, setResponseData] = useState<GenerateOutreachResponse | null>(null);
  const [showWhyPanel, setShowWhyPanel] = useState(false);
  const [recommendedHook, setRecommendedHook] = useState<BestHookResponse | null>(null);
  const [hookLoading, setHookLoading] = useState(true);

  const channel = candidate.bestChannel ?? "GitHub DM";

  const fetchRecommendedHook = async () => {
    setHookLoading(true);
    try {
      const params = new URLSearchParams({ candidateId: String(candidate.id), channel });
      const res = await fetch(`${import.meta.env.BASE_URL}api/outreach/best-hook?${params.toString()}`);
      if (res.ok) {
        const data: BestHookResponse = await res.json();
        setRecommendedHook(data);
      }
    } catch {
    } finally {
      setHookLoading(false);
    }
  };

  const generate = async () => {
    setLoading(true);
    setError(null);
    setCopied(false);
    setShowWhyPanel(false);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/outreach/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: candidate.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Generation failed");
      setMessage(data.message ?? "");
      setResponseData(data as GenerateOutreachResponse);
      setGenerated(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecommendedHook();
  }, []);

  const copy = async () => {
    if (!message) return;
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const stateColors: Record<string, string> = {
    STABLE: "text-slate-300 bg-slate-800 border-slate-700",
    OPENING: "text-blue-300 bg-blue-900/40 border-blue-800",
    SWITCHING: "text-yellow-300 bg-yellow-900/30 border-yellow-800",
    URGENT: "text-red-300 bg-red-900/30 border-red-800",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-2xl glass-panel rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-border/40 flex items-start justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-4 h-4 text-primary" />
              <h2 className="font-display font-bold text-white text-lg">Outreach Message</h2>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
              <span className="font-medium text-white">{candidate.fullName ?? candidate.username}</span>
              <span>·</span>
              <span>{CHANNEL_ICONS[channel]} {channel}</span>
              <span>·</span>
              <span className={clsx("text-xs px-1.5 py-0.5 rounded border font-mono", stateColors[candidate.state] ?? stateColors.STABLE)}>{candidate.state}</span>
              {candidate.hookType && (
                <>
                  <span>·</span>
                  <span className="text-xs text-primary font-mono">{HOOK_LABELS[candidate.hookType] ?? candidate.hookType}</span>
                </>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-white transition-colors mt-1 shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">
          <div className="p-6 space-y-4">
            {/* Recommended Hook Chip — shown before and after generation */}
            {(hookLoading || recommendedHook) && (
              <div>
                {hookLoading ? (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/5 border border-primary/15 text-xs text-muted-foreground animate-pulse">
                    <Zap className="w-3 h-3 text-primary shrink-0" />
                    Analysing best hook for {channel}…
                  </div>
                ) : recommendedHook && (
                  <button
                    onClick={() => !generated && !loading && generate()}
                    disabled={loading || generated}
                    className={clsx(
                      "w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border transition-all text-left",
                      !generated && !loading
                        ? "bg-primary/5 border-primary/30 hover:bg-primary/15 hover:border-primary/50 cursor-pointer"
                        : "bg-primary/5 border-primary/15 cursor-default"
                    )}
                  >
                    <Zap className="w-3.5 h-3.5 text-primary shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-xs text-primary font-semibold">Recommended: </span>
                      <span className="text-xs text-white font-medium">{recommendedHook.hookLabel}</span>
                      {recommendedHook.replyRate != null && (
                        <span className="text-xs text-muted-foreground ml-1">({recommendedHook.replyRate}% reply rate on {recommendedHook.channel})</span>
                      )}
                      {!generated && !loading && (
                        <span className="text-xs text-primary/70 ml-2">— click to generate with this hook</span>
                      )}
                    </div>
                    <span className={clsx(
                      "text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0",
                      CONFIDENCE_COLORS[recommendedHook.confidence]
                    )}>
                      {recommendedHook.confidence}
                    </span>
                  </button>
                )}
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                {error}
              </div>
            )}

            {/* Pre-generation state */}
            {!generated && !loading && !error && (
              <div className="flex flex-col items-center gap-4 py-10 text-muted-foreground">
                <Sparkles className="w-10 h-10 text-primary/40" />
                <div className="text-center space-y-1">
                  <p className="text-sm text-white font-medium">Ready to generate</p>
                  <p className="text-xs text-muted-foreground">
                    {hookLoading
                      ? "Loading hook recommendation…"
                      : "Click the recommended hook above, or use the Generate button below"}
                  </p>
                </div>
              </div>
            )}

            {/* Loading state */}
            {loading && (
              <div className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
                <Sparkles className="w-8 h-8 animate-pulse text-primary" />
                <p className="text-sm font-mono">Generating personalised message…</p>
              </div>
            )}

            {/* Generated message textarea */}
            {generated && !loading && (
              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                rows={10}
                className="w-full bg-secondary/30 border border-border/60 rounded-xl px-4 py-3 text-white text-sm font-mono resize-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-all leading-relaxed"
                placeholder="Message will appear here…"
              />
            )}

            {generated && !loading && message && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Sparkles className="w-3 h-3 text-primary" />
                AI-generated · you can edit above before sending
              </div>
            )}

            {/* Why this message? panel — shown only after generation */}
            {generated && !loading && responseData && (
              <div className="border border-border/40 rounded-xl overflow-hidden">
                <button
                  onClick={() => setShowWhyPanel(v => !v)}
                  className="w-full flex items-center justify-between px-4 py-3 bg-secondary/20 hover:bg-secondary/40 transition-colors text-left"
                >
                  <div className="flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 text-primary" />
                    <span className="text-xs font-semibold text-white">Why this message?</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={clsx(
                      "text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border",
                      CONFIDENCE_COLORS[responseData.confidenceLevel]
                    )}>
                      {responseData.confidenceLevel} confidence
                    </span>
                    {showWhyPanel ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
                  </div>
                </button>

                {showWhyPanel && (
                  <div className="px-4 py-4 space-y-3 bg-secondary/10">
                    {/* Hook type */}
                    <div className="space-y-1">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Hook Selected</p>
                      <div className="flex items-start gap-2">
                        <Zap className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                        <div>
                          <span className="text-xs font-semibold text-white">{HOOK_LABELS[responseData.selectedHook] ?? responseData.selectedHook}</span>
                          {responseData.replyRate != null && (
                            <span className="text-xs text-muted-foreground ml-1">· {responseData.replyRate}% reply rate</span>
                          )}
                          <p className="text-xs text-muted-foreground mt-0.5">{responseData.hookRationale}</p>
                        </div>
                      </div>
                    </div>

                    {/* Signals used */}
                    <div className="space-y-1">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Signals Used</p>
                      <div className="flex flex-wrap gap-1.5">
                        {responseData.contextUsed.map((signal) => (
                          <span
                            key={signal}
                            className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-md bg-primary/10 border border-primary/20 text-primary font-mono"
                          >
                            <BarChart3 className="w-2.5 h-2.5" />
                            {SIGNAL_LABELS[signal] ?? signal.replace(/_/g, " ")}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Confidence */}
                    <div className="space-y-1">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Confidence</p>
                      <div className="flex items-center gap-2">
                        <span className={clsx(
                          "text-xs font-bold px-2 py-1 rounded border font-mono",
                          CONFIDENCE_COLORS[responseData.confidenceLevel]
                        )}>
                          {responseData.confidenceLevel.toUpperCase()}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {responseData.confidenceLevel === "high"
                            ? "Strong signal data — message is well-targeted"
                            : responseData.confidenceLevel === "medium"
                            ? "Moderate signal data — message may benefit from manual tuning"
                            : "Limited signal data — hook was inferred from candidate archetype"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="px-6 pb-6 pt-2 flex gap-3 shrink-0 border-t border-border/20">
          <button
            onClick={generate}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 border border-border/50 text-sm font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={clsx("w-4 h-4", loading && "animate-spin")} />
            {generated ? "Regenerate" : "Generate"}
          </button>
          <button
            onClick={copy}
            disabled={loading || !generated || !message}
            className={clsx(
              "flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm transition-all disabled:opacity-50",
              copied
                ? "bg-green-500 text-black shadow-[0_0_20px_rgba(34,197,94,0.4)]"
                : "bg-primary hover:bg-primary/90 text-primary-foreground shadow-[0_0_20px_rgba(0,229,255,0.2)]"
            )}
          >
            {copied ? <><Check className="w-4 h-4" /> Copied!</> : <><Copy className="w-4 h-4" /> Copy Message</>}
          </button>
          {candidate.profileUrl && (
            <a
              href={candidate.profileUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-auto flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-secondary/50 border border-border/50 text-sm text-muted-foreground hover:text-white transition-colors"
            >
              <Send className="w-3.5 h-3.5" /> Open Profile
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
