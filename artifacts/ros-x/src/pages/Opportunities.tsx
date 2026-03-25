import { Layout } from "@/components/Layout";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import {
  Zap, TrendingUp, Target, AlertCircle, Clock, Users, Building2,
  RotateCcw, ChevronDown, ChevronUp, ExternalLink, Filter,
  MessageSquare, Phone, Flame, Star, Shield, Brain
} from "lucide-react";
import { clsx } from "clsx";
import { formatDistanceToNow } from "date-fns";

interface OpportunityCard {
  id: number;
  candidateId: number;
  jobId?: number | null;
  company?: string | null;
  hookType?: string | null;
  channel?: string | null;
  matchFitScore: number;
  timingReadinessScore: number;
  closeProbabilityScore: number;
  companyQualityScore: number;
  reachabilityScore: number;
  strategicValueScore: number;
  opportunityScore: number;
  estimatedFee: number;
  expectedValue: number;
  confidenceLevel: "low" | "medium" | "high";
  evidenceCount: number;
  missingSignals: string[];
  whyNow: string[];
  counterEvidence: string[];
  decisionSentence?: string | null;
  recommendedAction?: string | null;
  hookUsed?: string | null;
  channelUsed?: string | null;
  outcome?: string | null;
  actedAt?: string | null;
  updatedAt: string;
  candidate?: {
    id: number;
    username: string;
    fullName?: string | null;
    candidateType: string;
    state: string;
    feedStatus: string;
    avatarUrl?: string | null;
    profileUrl?: string | null;
    stack: string[];
    bestChannel?: string | null;
  } | null;
}

interface ReengagementItem {
  id: number;
  candidateId: number;
  suggestedHook: string;
  suggestedChannel: string;
  triggerReason: string;
  urgencyLevel: string;
  confidenceLevel: string;
  createdAt: string;
  candidate?: {
    id: number;
    username: string;
    fullName?: string | null;
    candidateType: string;
    state: string;
    feedStatus: string;
  } | null;
}

interface CompanyTruth {
  id: number;
  company: string;
  responseSpeedScore: number;
  offerAcceptanceScore: number;
  processQualityScore: number;
  roleClarityScore: number;
  candidateDropoffRisk: number;
  freelancerFitScore: number;
  silentHighPerformerFitScore: number;
  underutilizedFreelancerFitScore: number;
  averageTimeToDecision?: number | null;
  notes?: string | null;
}

function useOpportunities() {
  return useQuery<OpportunityCard[]>({
    queryKey: ["opportunities"],
    queryFn: () => customFetch("/api/opportunities"),
  });
}

function useTodayOpportunities() {
  return useQuery<OpportunityCard[]>({
    queryKey: ["opportunities", "today"],
    queryFn: () => customFetch("/api/opportunities/today"),
  });
}

function useReengagementSuggestions() {
  return useQuery<ReengagementItem[]>({
    queryKey: ["reengagement-suggestions"],
    queryFn: () => customFetch("/api/reengagement/suggestions"),
  });
}

function useCompanyTruths() {
  return useQuery<CompanyTruth[]>({
    queryKey: ["company-truths"],
    queryFn: () => customFetch("/api/companies/truth"),
  });
}

function ScoreBadge({ score, label }: { score: number; label: string }) {
  const pct = Math.round(score * 100);
  const color =
    pct >= 70 ? "text-green-400 bg-green-400/10 border-green-400/30" :
    pct >= 45 ? "text-yellow-400 bg-yellow-400/10 border-yellow-400/30" :
    "text-red-400 bg-red-400/10 border-red-400/30";
  return (
    <div className={clsx("flex flex-col items-center rounded-lg px-2 py-1.5 border text-center", color)}>
      <span className="text-lg font-bold font-mono leading-none">{pct}</span>
      <span className="text-[9px] font-mono uppercase mt-0.5 opacity-80">{label}</span>
    </div>
  );
}

function ConfidencePill({ level }: { level: string }) {
  const styles = {
    high: "bg-green-400/15 text-green-400 border-green-400/30",
    medium: "bg-yellow-400/15 text-yellow-400 border-yellow-400/30",
    low: "bg-red-400/15 text-red-400 border-red-400/30",
  };
  return (
    <span className={clsx("px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase font-bold", styles[level as keyof typeof styles] ?? styles.low)}>
      {level} confidence
    </span>
  );
}

function UrgencyPill({ level }: { level: string }) {
  const styles: Record<string, string> = {
    critical: "bg-red-500/20 text-red-400 border-red-500/40",
    high: "bg-orange-400/20 text-orange-400 border-orange-400/40",
    medium: "bg-yellow-400/20 text-yellow-400 border-yellow-400/40",
    low: "bg-muted/20 text-muted-foreground border-border/30",
  };
  return (
    <span className={clsx("px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase font-bold", styles[level] ?? styles.low)}>
      {level} urgency
    </span>
  );
}

function ActionButton({ action, onAct }: { action: string; onAct: () => void }) {
  const styles: Record<string, { cls: string; icon: React.ReactNode; label: string }> = {
    book_call: { cls: "bg-primary/20 text-primary border-primary/40 hover:bg-primary/30", icon: <Phone className="w-3.5 h-3.5" />, label: "Book Call" },
    pitch_job: { cls: "bg-purple-500/20 text-purple-400 border-purple-500/40 hover:bg-purple-500/30", icon: <Target className="w-3.5 h-3.5" />, label: "Pitch Job" },
    send_message: { cls: "bg-blue-500/20 text-blue-400 border-blue-500/40 hover:bg-blue-500/30", icon: <MessageSquare className="w-3.5 h-3.5" />, label: "Send Message" },
    warm_up: { cls: "bg-orange-400/20 text-orange-400 border-orange-400/40 hover:bg-orange-400/30", icon: <Flame className="w-3.5 h-3.5" />, label: "Warm Up" },
    reanimate: { cls: "bg-yellow-400/20 text-yellow-400 border-yellow-400/40 hover:bg-yellow-400/30", icon: <RotateCcw className="w-3.5 h-3.5" />, label: "Reanimate" },
    park: { cls: "bg-muted/20 text-muted-foreground border-border/40 hover:bg-muted/30", icon: <Clock className="w-3.5 h-3.5" />, label: "Park" },
  };
  const style = styles[action] ?? styles.send_message!;
  return (
    <button
      onClick={onAct}
      className={clsx("flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors", style.cls)}
    >
      {style.icon}
      {style.label}
    </button>
  );
}

function OpportunityCardItem({ opp, compact = false, onAct }: { opp: OpportunityCard; compact?: boolean; onAct?: (opp: OpportunityCard) => void }) {
  const [expanded, setExpanded] = useState(false);
  const isActed = !!opp.actedAt;

  return (
    <div className={clsx(
      "glass-panel rounded-2xl border transition-all",
      isActed ? "border-muted/30 opacity-60" : "border-border/50 hover:border-primary/30",
      compact ? "p-4" : "p-5"
    )}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-white font-medium text-sm">
              {opp.candidate?.fullName ?? opp.candidate?.username ?? `Candidate #${opp.candidateId}`}
            </span>
            {opp.candidate?.candidateType && (
              <span className="text-[10px] font-mono text-muted-foreground bg-secondary/50 px-1.5 py-0.5 rounded">
                {opp.candidate.candidateType}
              </span>
            )}
            {opp.company && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-primary/80">
                <Building2 className="w-3 h-3" />
                {opp.company}
              </span>
            )}
          </div>

          {opp.decisionSentence && (
            <p className="text-xs text-muted-foreground leading-relaxed mb-2">{opp.decisionSentence}</p>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <ConfidencePill level={opp.confidenceLevel} />
            <span className="text-[10px] font-mono text-muted-foreground">{opp.evidenceCount} signals</span>
            {opp.hookType && (
              <span className="text-[10px] font-mono bg-secondary/30 px-1.5 py-0.5 rounded text-muted-foreground">
                Hook: {opp.hookType.replace(/_/g, " ")}
              </span>
            )}
            {opp.channel && (
              <span className="text-[10px] font-mono bg-secondary/30 px-1.5 py-0.5 rounded text-muted-foreground">
                via {opp.channel}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <div className="text-lg font-bold font-mono text-primary">
              {Math.round(opp.opportunityScore * 100)}
            </div>
            <div className="text-[10px] font-mono text-muted-foreground">OPP SCORE</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold font-mono text-green-400">
              €{Math.round(opp.expectedValue / 1000)}k
            </div>
            <div className="text-[10px] font-mono text-muted-foreground">EXP VALUE</div>
          </div>
        </div>
      </div>

      {!compact && (
        <div className="mt-3 grid grid-cols-6 gap-2">
          <ScoreBadge score={opp.matchFitScore} label="Match" />
          <ScoreBadge score={opp.timingReadinessScore} label="Timing" />
          <ScoreBadge score={opp.closeProbabilityScore} label="Close" />
          <ScoreBadge score={opp.companyQualityScore} label="Company" />
          <ScoreBadge score={opp.reachabilityScore} label="Reach" />
          <ScoreBadge score={opp.strategicValueScore} label="Value" />
        </div>
      )}

      {expanded && (
        <div className="mt-3 space-y-2">
          {opp.whyNow.length > 0 && (
            <div>
              <div className="text-[10px] font-mono text-green-400/70 uppercase mb-1">Why Now</div>
              {opp.whyNow.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5 text-xs text-green-400/80 mb-0.5">
                  <span className="mt-1 w-1 h-1 rounded-full bg-green-400/60 shrink-0" />
                  {w}
                </div>
              ))}
            </div>
          )}
          {opp.counterEvidence.length > 0 && (
            <div>
              <div className="text-[10px] font-mono text-red-400/70 uppercase mb-1">Counter-Evidence</div>
              {opp.counterEvidence.map((c, i) => (
                <div key={i} className="flex items-start gap-1.5 text-xs text-red-400/80 mb-0.5">
                  <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
                  {c}
                </div>
              ))}
            </div>
          )}
          {opp.missingSignals.length > 0 && (
            <div>
              <div className="text-[10px] font-mono text-muted-foreground uppercase mb-1">Missing Signals</div>
              <div className="flex gap-1.5 flex-wrap">
                {opp.missingSignals.map((s, i) => (
                  <span key={i} className="text-[10px] font-mono text-muted-foreground bg-secondary/30 px-1.5 py-0.5 rounded border border-border/30">
                    {s.replace(/_/g, " ")}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {!isActed && opp.recommendedAction && onAct && (
            <ActionButton action={opp.recommendedAction} onAct={() => onAct(opp)} />
          )}
          {isActed && (
            <span className="text-[10px] font-mono text-muted-foreground">
              Acted {formatDistanceToNow(new Date(opp.actedAt!), { addSuffix: true })}
            </span>
          )}
          {opp.candidate?.profileUrl && (
            <a href={opp.candidate.profileUrl} target="_blank" rel="noopener noreferrer"
               className="text-muted-foreground hover:text-primary transition-colors">
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-muted-foreground hover:text-white transition-colors text-xs flex items-center gap-1"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {expanded ? "Less" : "Details"}
        </button>
      </div>
    </div>
  );
}

function ComputeOpportunitiesForm({ onComputed }: { onComputed: () => void }) {
  const [open, setOpen] = useState(false);
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [fee, setFee] = useState("15000");
  const [stack, setStack] = useState("");

  const mutation = useMutation({
    mutationFn: async () => {
      return customFetch(`/api/jobs/0/opportunities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company,
          title,
          estimatedFee: Number(fee),
          mustHaveStack: stack.split(",").map((s) => s.trim()).filter(Boolean),
        }),
      });
    },
    onSuccess: () => {
      setOpen(false);
      onComputed();
    },
  });

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-colors text-sm font-medium"
      >
        <Zap className="w-4 h-4" />
        Compute for Job
      </button>
    );
  }

  return (
    <div className="glass-panel rounded-2xl p-4 border border-primary/30 space-y-3">
      <div className="text-sm font-medium text-white">Compute Opportunities for a Role</div>
      <div className="grid grid-cols-2 gap-3">
        <input
          className="bg-secondary/30 border border-border/50 rounded-lg px-3 py-2 text-sm text-white placeholder-muted-foreground"
          placeholder="Company name"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
        />
        <input
          className="bg-secondary/30 border border-border/50 rounded-lg px-3 py-2 text-sm text-white placeholder-muted-foreground"
          placeholder="Job title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          className="bg-secondary/30 border border-border/50 rounded-lg px-3 py-2 text-sm text-white placeholder-muted-foreground"
          placeholder="Est. fee (€)"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
        />
        <input
          className="bg-secondary/30 border border-border/50 rounded-lg px-3 py-2 text-sm text-white placeholder-muted-foreground"
          placeholder="Must-have stack (comma-separated)"
          value={stack}
          onChange={(e) => setStack(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => mutation.mutate()}
          disabled={!company || mutation.isPending}
          className="px-4 py-2 rounded-lg bg-primary text-black text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {mutation.isPending ? "Computing..." : "Compute"}
        </button>
        <button onClick={() => setOpen(false)} className="px-4 py-2 rounded-lg text-muted-foreground text-sm hover:text-white transition-colors">
          Cancel
        </button>
      </div>
    </div>
  );
}

function ReengagementPanel({ items }: { items: ReengagementItem[] }) {
  if (items.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-6 border border-border/50 text-center text-muted-foreground text-sm">
        No reengagement suggestions right now. Run reanimate on parked candidates to generate suggestions.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.id} className="glass-panel rounded-xl p-4 border border-border/50 hover:border-yellow-400/30 transition-all">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-white font-medium text-sm">
                  {item.candidate?.fullName ?? item.candidate?.username ?? `Candidate #${item.candidateId}`}
                </span>
                {item.candidate?.candidateType && (
                  <span className="text-[10px] font-mono text-muted-foreground bg-secondary/50 px-1.5 py-0.5 rounded">
                    {item.candidate.candidateType}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mb-2">{item.triggerReason}</p>
              <div className="flex items-center gap-2 flex-wrap">
                <UrgencyPill level={item.urgencyLevel} />
                <ConfidencePill level={item.confidenceLevel} />
                <span className="text-[10px] font-mono text-muted-foreground bg-secondary/30 px-1.5 py-0.5 rounded">
                  {item.suggestedHook.replace(/_/g, " ")} via {item.suggestedChannel}
                </span>
              </div>
            </div>
            <div className="text-[10px] font-mono text-muted-foreground shrink-0">
              {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function CompanyTruthPanel({ companies }: { companies: CompanyTruth[] }) {
  if (companies.length === 0) {
    return (
      <div className="text-center text-muted-foreground text-sm py-8">
        No company data yet. Add companies via the API to build behavioral intelligence.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-panel rounded-xl p-3 border border-border/50">
          <div className="text-xs font-mono text-primary/80 uppercase mb-2">Fastest Responders</div>
          {[...companies].sort((a, b) => b.responseSpeedScore - a.responseSpeedScore).slice(0, 3).map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-white">{c.company}</span>
              <span className="font-mono text-green-400">{Math.round(c.responseSpeedScore * 100)}%</span>
            </div>
          ))}
        </div>
        <div className="glass-panel rounded-xl p-3 border border-border/50">
          <div className="text-xs font-mono text-purple-400/80 uppercase mb-2">Best for Silent High Performers</div>
          {[...companies].sort((a, b) => b.silentHighPerformerFitScore - a.silentHighPerformerFitScore).slice(0, 3).map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-white">{c.company}</span>
              <span className="font-mono text-purple-400">{Math.round(c.silentHighPerformerFitScore * 100)}%</span>
            </div>
          ))}
        </div>
        <div className="glass-panel rounded-xl p-3 border border-border/50">
          <div className="text-xs font-mono text-yellow-400/80 uppercase mb-2">Best for Freelancers</div>
          {[...companies].sort((a, b) => b.freelancerFitScore - a.freelancerFitScore).slice(0, 3).map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-white">{c.company}</span>
              <span className="font-mono text-yellow-400">{Math.round(c.freelancerFitScore * 100)}%</span>
            </div>
          ))}
        </div>
        <div className="glass-panel rounded-xl p-3 border border-border/50">
          <div className="text-xs font-mono text-red-400/80 uppercase mb-2">High Drop-off Risk</div>
          {[...companies].sort((a, b) => b.candidateDropoffRisk - a.candidateDropoffRisk).slice(0, 3).map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-white">{c.company}</span>
              <span className="font-mono text-red-400">{Math.round(c.candidateDropoffRisk * 100)}%</span>
            </div>
          ))}
        </div>
      </div>

      <div className="glass-panel rounded-xl border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/30 text-muted-foreground">
                <th className="text-left py-2.5 px-3 font-mono uppercase text-[10px]">Company</th>
                <th className="text-right py-2.5 px-2 font-mono uppercase text-[10px]">Speed</th>
                <th className="text-right py-2.5 px-2 font-mono uppercase text-[10px]">Offer Accept</th>
                <th className="text-right py-2.5 px-2 font-mono uppercase text-[10px]">Process</th>
                <th className="text-right py-2.5 px-2 font-mono uppercase text-[10px]">Dropoff Risk</th>
                <th className="text-right py-2.5 px-3 font-mono uppercase text-[10px]">Avg Decision</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => (
                <tr key={c.id} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                  <td className="py-2.5 px-3 text-white font-medium">{c.company}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-green-400">{Math.round(c.responseSpeedScore * 100)}%</td>
                  <td className="py-2.5 px-2 text-right font-mono text-primary">{Math.round(c.offerAcceptanceScore * 100)}%</td>
                  <td className="py-2.5 px-2 text-right font-mono text-blue-400">{Math.round(c.processQualityScore * 100)}%</td>
                  <td className="py-2.5 px-2 text-right font-mono text-red-400">{Math.round(c.candidateDropoffRisk * 100)}%</td>
                  <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                    {c.averageTimeToDecision ? `${c.averageTimeToDecision}d` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

type TabId = "feed" | "today" | "reengage" | "companies";

export default function Opportunities() {
  const [activeTab, setActiveTab] = useState<TabId>("today");
  const [filter, setFilter] = useState("all");
  const queryClient = useQueryClient();

  const { data: todayOpps = [], isLoading: todayLoading } = useTodayOpportunities();
  const { data: allOpps = [], isLoading: allLoading } = useOpportunities();
  const { data: reengagements = [], isLoading: reengageLoading } = useReengagementSuggestions();
  const { data: companies = [], isLoading: companiesLoading } = useCompanyTruths();

  const { data: knowledgeInsights = [] } = useQuery<Array<{ id: number; category: string; summary: string; source: string }>>({
    queryKey: ["knowledge-relevant-opps"],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/knowledge/relevant?limit=3`);
      if (!res.ok) return [];
      return res.json() as Promise<Array<{ id: number; category: string; summary: string; source: string }>>;
    },
    staleTime: 5 * 60 * 1000,
  });

  const actMutation = useMutation({
    mutationFn: async ({ id, action }: { id: number; action: string }) => {
      return customFetch(`/api/opportunities/${id}/act`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hookUsed: "system_recommended", channelUsed: "LinkedIn", decisionSource: "system_default" }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["opportunities"] });
    },
  });

  const filteredOpps = filter === "high"
    ? allOpps.filter((o) => o.confidenceLevel === "high")
    : filter === "acted"
    ? allOpps.filter((o) => !!o.actedAt)
    : filter === "pending"
    ? allOpps.filter((o) => !o.actedAt)
    : allOpps;

  const highestEV = [...allOpps].sort((a, b) => b.expectedValue - a.expectedValue).slice(0, 3);
  const weakestDeals = [...allOpps].sort((a, b) => a.opportunityScore - b.opportunityScore).slice(0, 3);

  const tabs: { id: TabId; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: "today", label: "Today's Top 5", icon: <Zap className="w-4 h-4" />, count: todayOpps.length },
    { id: "feed", label: "All Opportunities", icon: <TrendingUp className="w-4 h-4" />, count: allOpps.length },
    { id: "reengage", label: "Reengage Now", icon: <RotateCcw className="w-4 h-4" />, count: reengagements.length },
    { id: "companies", label: "Company Truth", icon: <Building2 className="w-4 h-4" />, count: companies.length },
  ];

  return (
    <Layout>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-display font-bold text-white tracking-wide animate-slide-up">
              Opportunity <span className="text-primary">Router</span>
            </h1>
            <p className="text-muted-foreground text-sm mt-1 animate-slide-up" style={{ animationDelay: "0.05s" }}>
              Who to contact today, for which role, at which company, via which channel — and why now.
            </p>
          </div>
          <ComputeOpportunitiesForm onComputed={() => {
            queryClient.invalidateQueries({ queryKey: ["opportunities"] });
          }} />
        </div>

        {knowledgeInsights.length > 0 && (
          <div className="glass-panel rounded-xl px-4 py-3 border border-border/20 animate-slide-up" style={{ animationDelay: "0.04s" }}>
            <div className="flex items-center gap-2 mb-2">
              <Brain className="w-3.5 h-3.5 text-purple-400" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-purple-400">Intelligence Insights</span>
              <span className="text-[10px] text-muted-foreground ml-1">— from knowledge base, influencing this view</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {knowledgeInsights.map((k) => (
                <div key={k.id} className="text-xs text-muted-foreground leading-snug border-l-2 pl-2" style={{ borderColor: "rgba(168,85,247,.4)" }}>
                  {k.summary}
                </div>
              ))}
            </div>
          </div>
        )}

        {allOpps.length > 0 && (
          <div className="grid grid-cols-3 gap-4 animate-slide-up" style={{ animationDelay: "0.08s" }}>
            <div className="glass-panel rounded-xl p-4 border border-border/50">
              <div className="text-xs font-mono text-muted-foreground uppercase mb-1">Total Opportunities</div>
              <div className="text-2xl font-bold font-mono text-white">{allOpps.length}</div>
            </div>
            <div className="glass-panel rounded-xl p-4 border border-green-400/30">
              <div className="text-xs font-mono text-muted-foreground uppercase mb-1">Highest EV</div>
              <div className="text-2xl font-bold font-mono text-green-400">
                €{highestEV[0] ? Math.round(highestEV[0].expectedValue / 1000) : 0}k
              </div>
            </div>
            <div className="glass-panel rounded-xl p-4 border border-yellow-400/30">
              <div className="text-xs font-mono text-muted-foreground uppercase mb-1">To Reengage</div>
              <div className="text-2xl font-bold font-mono text-yellow-400">{reengagements.length}</div>
            </div>
          </div>
        )}

        <div className="flex gap-1 border-b border-border/30 animate-slide-up" style={{ animationDelay: "0.1s" }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                "flex items-center gap-2 px-4 py-3 text-sm font-medium transition-all border-b-2 -mb-px",
                activeTab === tab.id
                  ? "text-primary border-primary"
                  : "text-muted-foreground border-transparent hover:text-white"
              )}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-primary/20 text-primary text-[10px] font-mono">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {activeTab === "today" && (
          <div className="space-y-4 animate-slide-up">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-display font-semibold text-white">Today's Top 5 Opportunities</h2>
              <span className="text-xs text-muted-foreground">— ranked by expected value</span>
            </div>
            {todayLoading ? (
              <div className="text-center text-muted-foreground py-10 text-sm">Loading...</div>
            ) : todayOpps.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 border border-border/50 text-center">
                <Target className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                <div className="text-white font-medium mb-1">No opportunities scored yet</div>
                <div className="text-muted-foreground text-sm">Click "Compute for Job" to evaluate candidates against a role.</div>
              </div>
            ) : (
              todayOpps.map((opp) => (
                <OpportunityCardItem
                  key={opp.id}
                  opp={opp}
                  onAct={(o) => actMutation.mutate({ id: o.id, action: o.recommendedAction ?? "send_message" })}
                />
              ))
            )}

            {allOpps.length > 0 && (
              <>
                <div className="grid grid-cols-2 gap-4 mt-6">
                  <div className="glass-panel rounded-xl p-4 border border-green-400/20">
                    <div className="flex items-center gap-2 mb-3">
                      <Star className="w-4 h-4 text-green-400" />
                      <span className="text-sm font-medium text-white">Highest EV</span>
                    </div>
                    {highestEV.map((opp) => (
                      <div key={opp.id} className="flex items-center justify-between text-xs mb-2">
                        <span className="text-muted-foreground truncate">
                          {opp.candidate?.fullName ?? opp.candidate?.username ?? `#${opp.candidateId}`}
                        </span>
                        <span className="font-mono text-green-400 shrink-0 ml-2">€{Math.round(opp.expectedValue / 1000)}k</span>
                      </div>
                    ))}
                  </div>
                  <div className="glass-panel rounded-xl p-4 border border-red-400/20">
                    <div className="flex items-center gap-2 mb-3">
                      <Shield className="w-4 h-4 text-red-400" />
                      <span className="text-sm font-medium text-white">Weakest Deals</span>
                    </div>
                    {weakestDeals.map((opp) => (
                      <div key={opp.id} className="flex items-center justify-between text-xs mb-2">
                        <span className="text-muted-foreground truncate">
                          {opp.candidate?.fullName ?? opp.candidate?.username ?? `#${opp.candidateId}`}
                        </span>
                        <span className="font-mono text-red-400 shrink-0 ml-2">{Math.round(opp.opportunityScore * 100)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === "feed" && (
          <div className="space-y-4 animate-slide-up">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                <h2 className="text-lg font-display font-semibold text-white">Opportunity Feed</h2>
              </div>
              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                {["all", "pending", "high", "acted"].map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={clsx(
                      "px-2.5 py-1 rounded-lg text-[11px] font-mono uppercase transition-colors",
                      filter === f ? "bg-primary/20 text-primary border border-primary/30" : "text-muted-foreground hover:text-white"
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            {allLoading ? (
              <div className="text-center text-muted-foreground py-10 text-sm">Loading...</div>
            ) : filteredOpps.length === 0 ? (
              <div className="text-center text-muted-foreground py-10 text-sm">No opportunities match this filter.</div>
            ) : (
              filteredOpps.map((opp) => (
                <OpportunityCardItem
                  key={opp.id}
                  opp={opp}
                  onAct={(o) => actMutation.mutate({ id: o.id, action: o.recommendedAction ?? "send_message" })}
                />
              ))
            )}
          </div>
        )}

        {activeTab === "reengage" && (
          <div className="space-y-4 animate-slide-up">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-yellow-400" />
              <h2 className="text-lg font-display font-semibold text-white">Reengage Now</h2>
              <span className="text-xs text-muted-foreground">— parked & no-reply candidates with a new angle</span>
            </div>
            {reengageLoading ? (
              <div className="text-center text-muted-foreground py-10 text-sm">Loading...</div>
            ) : (
              <ReengagementPanel items={reengagements} />
            )}
          </div>
        )}

        {activeTab === "companies" && (
          <div className="space-y-4 animate-slide-up">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-display font-semibold text-white">Company Truth Layer</h2>
              <span className="text-xs text-muted-foreground">— firm-level behavioral intelligence</span>
            </div>
            {companiesLoading ? (
              <div className="text-center text-muted-foreground py-10 text-sm">Loading...</div>
            ) : (
              <CompanyTruthPanel companies={companies} />
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
