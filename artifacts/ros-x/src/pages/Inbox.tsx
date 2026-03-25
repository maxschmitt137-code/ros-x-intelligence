import { useState } from "react";
import { Layout } from "@/components/Layout";
import {
  useListCandidates,
  useUpdateCandidateStatus,
  useGetStats,
  type Candidate,
  type BucketScoreboardRow,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Inbox as InboxIcon,
  CheckCircle,
  Archive,
  XCircle,
  User,
  MapPin,
  AlertTriangle,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  BarChart3,
  Search,
} from "lucide-react";
import { clsx } from "clsx";

function ConfidenceBadge({ level }: { level: string | null | undefined }) {
  if (!level) return null;
  const colors: Record<string, string> = {
    high: "bg-success/15 text-success border-success/30",
    medium: "bg-warning/15 text-warning border-warning/30",
    low: "bg-destructive/15 text-destructive border-destructive/30",
  };
  return (
    <span className={clsx("text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border", colors[level] ?? colors.medium)}>
      {level}
    </span>
  );
}

function ScoreBar({ label, value, max = 1, color = "primary" }: { label: string; value: number | null | undefined; max?: number; color?: string }) {
  if (value == null) return null;
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground w-20 shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-secondary/50 rounded-full overflow-hidden">
        <div
          className={clsx("h-full rounded-full transition-all", color === "primary" ? "bg-primary" : color === "success" ? "bg-success" : color === "destructive" ? "bg-destructive" : "bg-warning")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-white font-mono w-8 text-right">
        {max === 100 ? Math.round(value) : pct}
        {max === 100 ? "" : "%"}
      </span>
    </div>
  );
}

function InboxCard({ candidate, onAction }: { candidate: Candidate; onAction: (id: number, status: "active" | "parked" | "rejected") => void }) {
  const [expanded, setExpanded] = useState(false);

  const hasRedFlags = (candidate.redFlagCount ?? 0) > 0;
  const bucketLabel = candidate.importedFromBucket
    ? candidate.importedFromBucket.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())
    : null;

  return (
    <div className={clsx(
      "bg-card/60 border rounded-2xl overflow-hidden transition-all duration-200",
      hasRedFlags ? "border-destructive/30" : "border-border/40",
    )}>
      <div className="p-4">
        <div className="flex items-start gap-3">
          {candidate.avatarUrl ? (
            <img src={candidate.avatarUrl} alt={candidate.username} className="w-10 h-10 rounded-full border border-border/40 shrink-0" />
          ) : (
            <div className="w-10 h-10 rounded-full bg-secondary/50 border border-border/40 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-muted-foreground" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <a
                href={candidate.profileUrl ?? `https://github.com/${candidate.username}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-white hover:text-primary transition-colors truncate"
              >
                {candidate.fullName ?? candidate.username}
              </a>
              <span className="text-xs text-muted-foreground font-mono">@{candidate.username}</span>
              <ConfidenceBadge level={candidate.confidenceLevel} />
              {hasRedFlags && (
                <span className="flex items-center gap-1 text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border bg-destructive/10 text-destructive border-destructive/30">
                  <AlertTriangle className="w-3 h-3" />
                  {candidate.redFlagCount} flag{(candidate.redFlagCount ?? 0) > 1 ? "s" : ""}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
              {candidate.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {candidate.location}
                </span>
              )}
              {candidate.candidateType && (
                <span className="text-primary/70">{candidate.candidateType}</span>
              )}
              {bucketLabel && (
                <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary/80 border border-primary/20 font-mono text-[10px]">
                  {bucketLabel}
                </span>
              )}
              {candidate.importedFromQuery && (
                <span className="flex items-center gap-1 text-muted-foreground text-[10px] italic max-w-[220px] truncate" title={candidate.importedFromQuery}>
                  <Search className="w-3 h-3 shrink-0" />
                  {candidate.importedFromQuery}
                </span>
              )}
            </div>
          </div>

          <button
            onClick={() => setExpanded(!expanded)}
            className="text-muted-foreground hover:text-white transition-colors p-1 shrink-0"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {/* Scores row */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <div className="bg-secondary/30 rounded-xl p-2 text-center">
            <div className="text-muted-foreground mb-0.5">Qualification</div>
            <div className="font-mono font-bold text-white text-sm">
              {candidate.qualificationScore != null ? Math.round(candidate.qualificationScore) : "—"}
              <span className="text-[10px] text-muted-foreground">/100</span>
            </div>
          </div>
          <div className="bg-secondary/30 rounded-xl p-2 text-center">
            <div className="text-muted-foreground mb-0.5">Activation</div>
            <div className="font-mono font-bold text-white text-sm">
              {candidate.activationScore != null ? `${Math.round(candidate.activationScore * 100)}%` : "—"}
            </div>
          </div>
          <div className="bg-secondary/30 rounded-xl p-2 text-center">
            <div className="text-muted-foreground mb-0.5">Priority</div>
            <div className={clsx(
              "font-mono font-bold text-sm",
              (candidate.priorityScore ?? 0) >= 0.6 ? "text-success" :
              (candidate.priorityScore ?? 0) >= 0.4 ? "text-warning" : "text-muted-foreground"
            )}>
              {candidate.priorityScore != null ? `${Math.round(candidate.priorityScore * 100)}%` : "—"}
            </div>
          </div>
        </div>

        {/* Red flags */}
        {hasRedFlags && candidate.redFlags && candidate.redFlags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {candidate.redFlags.map((flag, i) => (
              <span key={i} className="text-[10px] px-2 py-0.5 rounded-full bg-destructive/10 text-destructive border border-destructive/20">
                {flag}
              </span>
            ))}
          </div>
        )}

        {/* Expanded: positive signals, scores bars, stack */}
        {expanded && (
          <div className="mt-3 pt-3 border-t border-border/30 space-y-3">
            {(candidate.positiveSignals?.length ?? 0) > 0 && (
              <div>
                <div className="text-[10px] font-mono uppercase text-muted-foreground mb-1.5 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-success" /> Positive Signals
                </div>
                <div className="flex flex-wrap gap-1">
                  {candidate.positiveSignals!.map((s, i) => (
                    <span key={i} className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success border border-success/20">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <ScoreBar label="Switch Prob" value={candidate.switchProbability} color="warning" />
              <ScoreBar label="Contactability" value={candidate.contactability} color="success" />
              {candidate.forkRatio != null && (
                <ScoreBar label="Fork Ratio" value={candidate.forkRatio} color={candidate.forkRatio > 0.6 ? "destructive" : "primary"} />
              )}
            </div>

            {(candidate.repoLanguages?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1">
                {candidate.repoLanguages!.map((l) => (
                  <span key={l} className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">{l}</span>
                ))}
              </div>
            )}

            {candidate.notes && (
              <p className="text-xs text-muted-foreground italic line-clamp-2">{candidate.notes}</p>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => onAction(candidate.id, "active")}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-primary/15 border border-primary/30 text-primary text-xs font-semibold hover:bg-primary/25 transition-colors"
          >
            <CheckCircle className="w-3.5 h-3.5" />
            Promote
          </button>
          <button
            onClick={() => onAction(candidate.id, "parked")}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-warning/10 border border-warning/30 text-warning text-xs font-semibold hover:bg-warning/20 transition-colors"
          >
            <Archive className="w-3.5 h-3.5" />
            Park
          </button>
          <button
            onClick={() => onAction(candidate.id, "rejected")}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors"
          >
            <XCircle className="w-3.5 h-3.5" />
            Reject
          </button>
        </div>
      </div>
    </div>
  );
}

function QueryScoreboard({ rows }: { rows: BucketScoreboardRow[] }) {
  const hasData = rows.some((r) => r.totalFound > 0);
  if (!hasData) return null;

  const hasOutcomes = rows.some((r) => (r.contacted ?? 0) > 0);

  return (
    <div className="bg-card/40 border border-border/40 rounded-2xl p-4 mb-6">
      <div className="flex items-center gap-2 mb-3">
        <BarChart3 className="w-4 h-4 text-primary" />
        <h3 className="font-semibold text-white text-sm">Query Scoreboard</h3>
        <span className="text-xs text-muted-foreground">— which searches produce signal</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b border-border/30">
              <th className="text-left py-2 pr-3 font-mono uppercase text-[10px]">Bucket</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Found</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Qual %</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Staged</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Promoted %</th>
              {hasOutcomes && <>
                <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Contacted %</th>
                <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Replied %</th>
                <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Call Booked %</th>
              </>}
              <th className="text-right py-2 pl-2 font-mono uppercase text-[10px]">Rejected %</th>
            </tr>
          </thead>
          <tbody>
            {rows.filter((r) => r.totalFound > 0).map((row) => (
              <tr key={row.bucket} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                <td className="py-2 pr-3 text-white font-medium">{row.label}</td>
                <td className="py-2 px-2 text-right font-mono text-muted-foreground">{row.totalFound}</td>
                <td className="py-2 px-2 text-right font-mono">
                  <span className={clsx((row.qualifiedRate ?? 0) > 0 ? "text-success" : "text-muted-foreground")}>
                    {row.qualified}<span className="text-muted-foreground text-[10px] ml-1">({row.qualifiedRate ?? 0}%)</span>
                  </span>
                </td>
                <td className="py-2 px-2 text-right font-mono text-warning">{row.staged}</td>
                <td className="py-2 px-2 text-right font-mono">
                  <span className={clsx((row.promotedRate ?? 0) > 0 ? "text-primary" : "text-muted-foreground")}>
                    {row.promoted}<span className="text-muted-foreground text-[10px] ml-1">({row.promotedRate ?? 0}%)</span>
                  </span>
                </td>
                {hasOutcomes && <>
                  <td className="py-2 px-2 text-right font-mono">
                    <span className={clsx((row.contactedRate ?? 0) > 0 ? "text-primary" : "text-muted-foreground")}>
                      {row.contacted ?? 0}<span className="text-muted-foreground text-[10px] ml-1">({row.contactedRate ?? 0}%)</span>
                    </span>
                  </td>
                  <td className="py-2 px-2 text-right font-mono">
                    <span className={clsx((row.repliedRate ?? 0) > 0 ? "text-success" : "text-muted-foreground")}>
                      {row.replied ?? 0}<span className="text-muted-foreground text-[10px] ml-1">({row.repliedRate ?? 0}%)</span>
                    </span>
                  </td>
                  <td className="py-2 px-2 text-right font-mono">
                    <span className={clsx((row.callBookedRate ?? 0) > 0 ? "text-success" : "text-muted-foreground")}>
                      {row.callBooked ?? 0}<span className="text-muted-foreground text-[10px] ml-1">({row.callBookedRate ?? 0}%)</span>
                    </span>
                  </td>
                </>}
                <td className="py-2 pl-2 text-right font-mono">
                  <span className={clsx((row.rejectedRate ?? 0) > 0 ? "text-destructive" : "text-muted-foreground")}>
                    {row.rejected}<span className="text-muted-foreground text-[10px] ml-1">({row.rejectedRate ?? 0}%)</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Inbox() {
  const queryClient = useQueryClient();
  const { data: staged, isLoading, isFetching } = useListCandidates({ tab: "inbox" });
  const { data: stats } = useGetStats();
  const { mutate: updateStatus } = useUpdateCandidateStatus();

  const stagedCandidates = staged ?? [];

  const handleAction = (id: number, status: "active" | "parked" | "rejected") => {
    updateStatus(
      { id, data: { feedStatus: status } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
          queryClient.invalidateQueries({ queryKey: ["/api/intel/stats"] });
        },
      }
    );
  };

  return (
    <Layout>
      <div className="max-w-5xl mx-auto pb-20">
        <div className="mb-6">
          <h1 className="text-3xl font-display font-bold text-white mb-2 flex items-center gap-3">
            <InboxIcon className="w-7 h-7 text-primary" />
            Inbox
            {isFetching && <RefreshCw className="w-5 h-5 text-primary animate-spin" />}
            {stagedCandidates.length > 0 && (
              <span className="ml-1 px-2.5 py-0.5 rounded-full bg-warning/20 border border-warning/40 text-warning text-sm font-bold font-mono">
                {stagedCandidates.length}
              </span>
            )}
          </h1>
          <p className="text-muted-foreground">Review imported candidates · Promote to Feed, Park for later, or Reject to exclude</p>
        </div>

        {/* Query Scoreboard */}
        {stats?.queryScoreboard && <QueryScoreboard rows={stats.queryScoreboard} />}

        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-40 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
            ))}
          </div>
        ) : stagedCandidates.length === 0 ? (
          <div className="p-12 text-center bg-card/30 border border-border/30 rounded-2xl border-dashed">
            <InboxIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-40" />
            <h3 className="text-lg font-medium text-white mb-1">Inbox is clear</h3>
            <p className="text-muted-foreground text-sm">
              No candidates awaiting review. Run a search in Scout to populate the inbox.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {stagedCandidates.map((candidate) => (
              <InboxCard key={candidate.id} candidate={candidate} onAction={handleAction} />
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
