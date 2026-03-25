import { useState, useCallback } from "react";
import { Layout } from "@/components/Layout";
import { MessageModal } from "@/components/MessageModal";
import { OutcomeModal } from "@/components/OutcomeModal";
import { useListCandidates, type Candidate } from "@workspace/api-client-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Zap, RefreshCw, CheckCircle2, XCircle, ChevronRight,
  AlertTriangle, Mail, Linkedin, MessageSquare, Github,
  Twitter, User, Clock, SkipForward, Target, TrendingUp,
  ArrowRight, Sparkles, Shield,
} from "lucide-react";
import { clsx } from "clsx";
import { Link } from "wouter";

type ActionType = "first_touch" | "follow_up" | "re_engage" | "address_objection" | "push_to_close";

interface ActionCard {
  candidateId: number;
  candidateName: string;
  avatarUrl: string | null;
  role: string | null;
  company: string | null;
  actionType: ActionType;
  actionLabel: string;
  actionColor: string;
  channel: string;
  ev: number;
  successProb: number;
  placementValue: number;
  frictionCost: number;
  riskPenalty: number;
  reasonChip: string;
  ghostingRiskScore: number;
}

interface DecisionFeedResponse {
  actions: ActionCard[];
  summary: string | null;
  totalActiveCandidates: number;
  nextFollowUpDays: number | null;
  isEmpty: boolean;
}

const ACTION_BADGE_STYLES: Record<ActionType, string> = {
  first_touch: "bg-primary/15 text-primary border-primary/30",
  follow_up: "bg-warning/15 text-warning border-warning/30",
  re_engage: "bg-purple-500/15 text-purple-400 border-purple-400/30",
  address_objection: "bg-destructive/15 text-destructive border-destructive/30",
  push_to_close: "bg-success/15 text-success border-success/30",
};

const ACTION_ACCENT: Record<ActionType, string> = {
  first_touch: "border-primary/20",
  follow_up: "border-warning/20",
  re_engage: "border-purple-400/20",
  address_objection: "border-destructive/20",
  push_to_close: "border-success/20",
};

const CHANNEL_ICON: Record<string, React.ReactNode> = {
  email: <Mail className="w-3.5 h-3.5" />,
  linkedin: <Linkedin className="w-3.5 h-3.5" />,
  whatsapp: <MessageSquare className="w-3.5 h-3.5" />,
  github: <Github className="w-3.5 h-3.5" />,
  twitter: <Twitter className="w-3.5 h-3.5" />,
};

const SKIP_REASONS = ["Too busy", "Wrong timing", "Not relevant", "Already contacted", "Other"];

function EvBar({ ev, max }: { ev: number; max: number }) {
  const pct = Math.min(Math.max((ev / Math.max(max, 1)) * 100, 0), 100);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1 rounded-full bg-border/30">
        <div
          className="h-1 rounded-full bg-gradient-to-r from-primary/60 to-primary transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-[10px] font-mono text-primary shrink-0">
        €{Math.round(ev / 1000)}k EV
      </span>
    </div>
  );
}

function ChannelBadge({ channel }: { channel: string }) {
  return (
    <span className="flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-secondary border border-border/50 text-muted-foreground">
      {CHANNEL_ICON[channel] ?? <Mail className="w-3.5 h-3.5" />}
      {channel}
    </span>
  );
}

function GhostingPill({ score }: { score: number }) {
  if (score < 40) return null;
  const isHigh = score >= 70;
  return (
    <span className={clsx(
      "flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-md border",
      isHigh
        ? "bg-destructive/10 text-destructive border-destructive/30"
        : "bg-warning/10 text-warning border-warning/30"
    )}>
      <Shield className="w-3 h-3" />
      {isHigh ? "High" : "Med"} ghost risk
    </span>
  );
}

function ActionCardComponent({
  card,
  maxEv,
  onDone,
  onSkip,
  candidate,
  onOpenMessage,
}: {
  card: ActionCard;
  maxEv: number;
  onDone: () => void;
  onSkip: (reason?: string) => void;
  candidate: Candidate | undefined;
  onOpenMessage: () => void;
}) {
  const [showSkipMenu, setShowSkipMenu] = useState(false);
  const [showDoneModal, setShowDoneModal] = useState(false);

  const handleSkip = (reason: string) => {
    setShowSkipMenu(false);
    onSkip(reason);
  };

  const handleDone = () => {
    setShowDoneModal(false);
    onDone();
  };

  const ctaLabel = {
    first_touch: "Write Message",
    follow_up: "Write Follow-Up",
    re_engage: "Re-engage",
    address_objection: "Write Response",
    push_to_close: "Message Now",
  }[card.actionType] ?? "Do This Now";

  const initials = card.candidateName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className={clsx(
      "glass-panel rounded-2xl border overflow-hidden animate-slide-up transition-all",
      ACTION_ACCENT[card.actionType]
    )}>
      <div className="p-5">
        <div className="flex items-start gap-4">
          {/* Avatar */}
          <div className="shrink-0 w-10 h-10 rounded-xl bg-secondary border border-border/50 flex items-center justify-center overflow-hidden">
            {card.avatarUrl ? (
              <img src={card.avatarUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-sm font-bold text-muted-foreground">{initials}</span>
            )}
          </div>

          {/* Main content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Link
                    href={`/candidates/${card.candidateId}`}
                    className="font-semibold text-white hover:text-primary transition-colors text-sm truncate"
                  >
                    {card.candidateName}
                  </Link>
                  {card.role && (
                    <span className="text-xs text-muted-foreground truncate">· {card.role}</span>
                  )}
                </div>
                {card.company && (
                  <div className="text-[10px] text-muted-foreground font-mono mt-0.5">{card.company}</div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <GhostingPill score={card.ghostingRiskScore} />
                <span className={clsx(
                  "text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border",
                  ACTION_BADGE_STYLES[card.actionType]
                )}>
                  {card.actionLabel}
                </span>
              </div>
            </div>

            {/* Reason chip */}
            <div className="flex items-center gap-1.5 mb-3">
              <Zap className="w-3 h-3 text-primary/60 shrink-0" />
              <span className="text-xs text-muted-foreground italic leading-snug">{card.reasonChip}</span>
            </div>

            {/* EV bar + channel badge */}
            <div className="flex items-center gap-3 mb-3">
              <div className="flex-1">
                <EvBar ev={card.ev} max={maxEv} />
              </div>
              <ChannelBadge channel={card.channel} />
            </div>
          </div>
        </div>

        {/* Actions row */}
        <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border/20">
          <button
            onClick={onOpenMessage}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-black text-xs font-bold transition-all shadow-[0_0_12px_rgba(0,229,255,0.15)] hover:shadow-[0_0_20px_rgba(0,229,255,0.3)]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {ctaLabel}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setShowDoneModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-success/10 hover:bg-success/20 border border-success/30 text-success text-xs font-semibold transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Done
          </button>

          <div className="relative ml-auto">
            <button
              onClick={() => setShowSkipMenu((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary/50 hover:bg-secondary border border-border/50 text-muted-foreground hover:text-white text-xs transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Skip
            </button>
            {showSkipMenu && (
              <div className="absolute right-0 top-full mt-1 z-10 bg-card border border-border rounded-xl shadow-2xl overflow-hidden w-44">
                {SKIP_REASONS.map((reason) => (
                  <button
                    key={reason}
                    onClick={() => handleSkip(reason)}
                    className="w-full text-left px-3 py-2 text-xs text-muted-foreground hover:text-white hover:bg-secondary transition-colors"
                  >
                    {reason}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Done outcome modal */}
      {showDoneModal && candidate && (
        <OutcomeModal
          candidateId={card.candidateId}
          candidateName={card.candidateName}
          querySource={candidate.importedFromQuery}
          roleTemplateId={candidate.importedWithRoleTemplateId}
          hookUsed={candidate.hookType}
          channel={candidate.bestChannel}
          onClose={handleDone}
        />
      )}
    </div>
  );
}

export default function Feed() {
  const queryClient = useQueryClient();
  const { data: candidates } = useListCandidates({ tab: "feed" });
  const [messageCandidate, setMessageCandidate] = useState<Candidate | null>(null);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const { data: feedData, isLoading, isFetching, refetch } = useQuery<DecisionFeedResponse>({
    queryKey: ["decision-feed"],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/intel/decision-feed`);
      if (!res.ok) throw new Error("Failed to load decision feed");
      return res.json();
    },
    staleTime: 60 * 1000,
  });

  const actMutation = useMutation({
    mutationFn: async (data: { candidateId: number; actionType: string; outcome?: string }) => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/intel/decision-feed/act`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Act failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["decision-feed"] });
    },
  });

  const skipMutation = useMutation({
    mutationFn: async (data: { nbaEventId: number; skipReason?: string }) => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/intel/decision-feed/skip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Skip failed");
    },
  });

  const handleDone = useCallback((card: ActionCard, idx: number) => {
    const key = `${card.candidateId}-${idx}`;
    setDismissedIds((prev) => new Set([...prev, key]));
    actMutation.mutate({ candidateId: card.candidateId, actionType: card.actionType });
  }, [actMutation]);

  const handleSkip = useCallback((card: ActionCard, idx: number, reason?: string) => {
    const key = `${card.candidateId}-${idx}`;
    setDismissedIds((prev) => new Set([...prev, key]));
    skipMutation.mutate({ nbaEventId: 0, skipReason: reason });
  }, [skipMutation]);

  const handleOpenMessage = useCallback((card: ActionCard) => {
    const candidate = candidates?.find((c) => c.id === card.candidateId);
    if (candidate) setMessageCandidate(candidate);
  }, [candidates]);

  const visibleActions = (feedData?.actions ?? []).filter((card, idx) => {
    const key = `${card.candidateId}-${idx}`;
    return !dismissedIds.has(key);
  });

  const maxEv = Math.max(...visibleActions.map((c) => c.ev), 1);

  if (isLoading) {
    return (
      <Layout>
        <div className="max-w-3xl mx-auto space-y-4 pb-20">
          <div className="h-20 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
          ))}
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5 pb-20">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-1 flex items-center gap-3">
              Decision Feed
              {isFetching && <RefreshCw className="w-5 h-5 text-primary animate-spin" />}
            </h1>
            <p className="text-muted-foreground text-sm">Next Best Action Engine · ranked by expected placement value</p>
          </div>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary/50 border border-border/50 hover:bg-secondary transition-colors text-muted-foreground hover:text-white text-xs disabled:opacity-50"
          >
            <RefreshCw className={clsx("w-3.5 h-3.5", isFetching && "animate-spin")} />
            Refresh
          </button>
        </div>

        {/* Daily Summary Banner */}
        {feedData?.summary && visibleActions.length > 0 && (
          <div className="flex items-start gap-3 px-5 py-4 rounded-2xl bg-primary/5 border border-primary/15 animate-fade-in">
            <TrendingUp className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p className="text-sm text-white/80">{feedData.summary}</p>
          </div>
        )}

        {/* Empty state */}
        {(feedData?.isEmpty || visibleActions.length === 0) && !isLoading && (
          <div className="flex flex-col items-center gap-4 py-16 text-center">
            <div className="w-16 h-16 rounded-2xl bg-success/10 border border-success/20 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-success" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-white mb-1">Pipeline is well-managed</h3>
              <p className="text-muted-foreground text-sm">
                {feedData?.nextFollowUpDays
                  ? `Next follow-up due in ${feedData.nextFollowUpDays} days.`
                  : "No high-priority actions right now. Check back tomorrow."}
              </p>
            </div>
            <Link
              href="/pipeline"
              className="flex items-center gap-1.5 text-xs text-primary hover:underline font-mono"
            >
              View full pipeline <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Action cards */}
        {visibleActions.map((card, idx) => {
          const candidate = candidates?.find((c) => c.id === card.candidateId);
          return (
            <ActionCardComponent
              key={`${card.candidateId}-${idx}`}
              card={card}
              maxEv={maxEv}
              onDone={() => handleDone(card, idx)}
              onSkip={(reason) => handleSkip(card, idx, reason)}
              candidate={candidate}
              onOpenMessage={() => handleOpenMessage(card)}
            />
          );
        })}

        {/* See full pipeline link */}
        {visibleActions.length > 0 && (
          <div className="flex items-center justify-center pt-2">
            <Link
              href="/pipeline"
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-white transition-colors font-mono"
            >
              <Target className="w-3.5 h-3.5" />
              View all {feedData?.totalActiveCandidates ?? 0} active candidates in pipeline
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}
      </div>

      {/* Message modal */}
      {messageCandidate && (
        <MessageModal
          candidate={messageCandidate}
          onClose={() => {
            setMessageCandidate(null);
            refetch();
          }}
        />
      )}
    </Layout>
  );
}
