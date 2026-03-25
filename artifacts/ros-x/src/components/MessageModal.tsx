import { useState, useEffect } from "react";
import { X, Copy, Check, RefreshCw, Sparkles, Send } from "lucide-react";
import { clsx } from "clsx";
import type { Candidate } from "@workspace/api-client-react";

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

export function MessageModal({ candidate, onClose }: Props) {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/outreach/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: candidate.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Generation failed");
      setMessage(data.message ?? "");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    generate();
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
        className="w-full max-w-2xl glass-panel rounded-2xl overflow-hidden shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-border/40 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-4 h-4 text-primary" />
              <h2 className="font-display font-bold text-white text-lg">Outreach Message</h2>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="font-medium text-white">{candidate.fullName ?? candidate.username}</span>
              <span>·</span>
              <span>{CHANNEL_ICONS[candidate.bestChannel ?? "GitHub DM"]} {candidate.bestChannel ?? "GitHub DM"}</span>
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
          <button onClick={onClose} className="text-muted-foreground hover:text-white transition-colors mt-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
              <Sparkles className="w-8 h-8 animate-pulse text-primary" />
              <p className="text-sm font-mono">Generating personalised message…</p>
            </div>
          ) : (
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={10}
              className="w-full bg-secondary/30 border border-border/60 rounded-xl px-4 py-3 text-white text-sm font-mono resize-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-all leading-relaxed"
              placeholder="Message will appear here…"
            />
          )}

          {!loading && message && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="w-3 h-3 text-primary" />
              AI-generated · you can edit above before sending
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-6 pb-6 flex gap-3">
          <button
            onClick={generate}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 border border-border/50 text-sm font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={clsx("w-4 h-4", loading && "animate-spin")} /> Regenerate
          </button>
          <button
            onClick={copy}
            disabled={loading || !message}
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
