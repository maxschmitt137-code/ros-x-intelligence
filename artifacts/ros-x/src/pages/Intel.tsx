import { Layout } from "@/components/Layout";
import {
  useGetStats,
  type BucketScoreboardRow,
  type QueryScoreboardRow,
  type TemplatePerformanceRow,
  type HookPerformanceRow,
} from "@workspace/api-client-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import {
  Users, PhoneCall, ThermometerSun, Briefcase, Activity, AlertTriangle,
  BarChart3, Lightbulb, Target, Zap, ParkingSquare, Trophy, Building2, RotateCcw,
  TrendingUp, TrendingDown, Minus, Brain, Shield, MessageCircle, Code2, Sigma,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { clsx } from "clsx";
import { Link } from "wouter";

interface KpiDashboard {
  replyRate: number;
  interestedRate: number;
  bookedCallRate: number;
  placementRate: number;
  totalContacted: number;
  totalReplied: number;
  totalInterested: number;
  totalBooked: number;
  totalPlaced: number;
  avgExpectedValuePerCandidate: number;
  precision20: number;
}

function KpiTile({
  label, value, subtitle, trend, color = "text-white"
}: {
  label: string;
  value: string | number;
  subtitle?: string;
  trend?: "up" | "down" | "neutral";
  color?: string;
}) {
  const TrendIcon = trend === "up" ? TrendingUp : trend === "down" ? TrendingDown : Minus;
  const trendColor = trend === "up" ? "text-success" : trend === "down" ? "text-destructive" : "text-muted-foreground";
  return (
    <div className="glass-panel p-4 rounded-2xl border border-border/30">
      <div className="flex items-start justify-between mb-2">
        <div className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground">{label}</div>
        {trend && <TrendIcon className={clsx("w-3.5 h-3.5 shrink-0", trendColor)} />}
      </div>
      <div className={clsx("font-display text-3xl font-bold leading-none mb-1", color)}>{value}</div>
      {subtitle && <div className="text-[10px] text-muted-foreground font-mono">{subtitle}</div>}
    </div>
  );
}

function KpiDashboardPanel({ kpi }: { kpi: KpiDashboard }) {
  const hasData = kpi.totalContacted > 0;
  return (
    <div className="glass-panel p-6 rounded-2xl animate-slide-up border border-primary/10" style={{ animationDelay: "0.02s" }}>
      <div className="flex items-center gap-2 mb-5">
        <TrendingUp className="w-5 h-5 text-primary" />
        <h3 className="text-lg font-display font-semibold text-white">KPI Dashboard</h3>
        <span className="text-xs text-muted-foreground">— real placement funnel metrics</span>
      </div>

      {!hasData ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          Log outcomes on candidates to unlock KPI metrics.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mb-4">
            <KpiTile
              label="Reply Rate"
              value={`${kpi.replyRate}%`}
              subtitle={`${kpi.totalReplied} of ${kpi.totalContacted} contacted`}
              color={kpi.replyRate >= 30 ? "text-success" : kpi.replyRate >= 15 ? "text-warning" : "text-destructive"}
              trend={kpi.replyRate >= 25 ? "up" : kpi.replyRate >= 10 ? "neutral" : "down"}
            />
            <KpiTile
              label="Interested Rate"
              value={`${kpi.interestedRate}%`}
              subtitle={`${kpi.totalInterested} showed interest`}
              color={kpi.interestedRate >= 20 ? "text-success" : kpi.interestedRate >= 10 ? "text-warning" : "text-white"}
              trend={kpi.interestedRate >= 15 ? "up" : "neutral"}
            />
            <KpiTile
              label="Booked Call Rate"
              value={`${kpi.bookedCallRate}%`}
              subtitle={`${kpi.totalBooked} calls booked`}
              color={kpi.bookedCallRate >= 15 ? "text-success" : kpi.bookedCallRate >= 5 ? "text-warning" : "text-white"}
              trend={kpi.bookedCallRate >= 10 ? "up" : "neutral"}
            />
            <KpiTile
              label="Placement Rate"
              value={`${kpi.placementRate}%`}
              subtitle={`${kpi.totalPlaced} placed of ${kpi.totalBooked} booked`}
              color={kpi.placementRate >= 30 ? "text-success" : kpi.placementRate >= 10 ? "text-warning" : "text-white"}
              trend={kpi.placementRate >= 25 ? "up" : "neutral"}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <KpiTile
              label="Avg. Expected Value / Candidate"
              value={`€${kpi.avgExpectedValuePerCandidate.toLocaleString()}`}
              subtitle="weighted by timing & contactability"
              color="text-warning"
            />
            <KpiTile
              label="Precision@20"
              value={`${kpi.precision20}%`}
              subtitle="top 20 feed candidates that converted"
              color={kpi.precision20 >= 40 ? "text-success" : kpi.precision20 >= 20 ? "text-warning" : "text-white"}
              trend={kpi.precision20 >= 35 ? "up" : kpi.precision20 >= 15 ? "neutral" : "down"}
            />
          </div>
        </>
      )}
    </div>
  );
}

interface ParkReason {
  reason: string;
  count: number;
}

interface MatchPerformance {
  avgFinalMatchScore: number;
  avgCloseProbability: number;
  totalMatches: number;
  topJobsByMatchCount: Array<{
    jobId: number;
    jobTitle: string;
    company: string;
    matchCount: number;
    avgScore: number;
  }>;
}

function ParkReasonsPanel({ data }: { data: ParkReason[] }) {
  if (!data || data.length === 0) return null;
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <div className="glass-panel p-6 rounded-2xl animate-slide-up" style={{ animationDelay: "0.23s" }}>
      <div className="flex items-center gap-2 mb-5">
        <ParkingSquare className="w-5 h-5 text-warning" />
        <h3 className="text-lg font-display font-semibold text-white">Why Candidates Were Parked</h3>
        <span className="text-xs text-muted-foreground">— breakdown by reason</span>
      </div>
      <div className="space-y-3">
        {data.map((row, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="w-4 text-xs font-mono text-muted-foreground text-right shrink-0">{row.count}</div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-white truncate pr-2" title={row.reason}>{row.reason}</span>
              </div>
              <div className="h-1.5 rounded-full bg-secondary">
                <div
                  className={clsx("h-1.5 rounded-full transition-all", i === 0 ? "bg-warning" : "bg-muted-foreground/50")}
                  style={{ width: `${Math.round((row.count / max) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MatchPerformancePanel({ data }: { data: MatchPerformance }) {
  return (
    <div className="glass-panel p-6 rounded-2xl animate-slide-up border border-primary/10" style={{ animationDelay: "0.25s" }}>
      <div className="flex items-center gap-2 mb-5">
        <Trophy className="w-5 h-5 text-primary" />
        <h3 className="text-lg font-display font-semibold text-white">Match Performance</h3>
        <span className="text-xs text-muted-foreground">— {data.totalMatches} total matches run</span>
      </div>
      <div className="grid grid-cols-2 gap-4 mb-5">
        <div className="bg-card/40 border border-border/30 rounded-xl p-4 text-center">
          <div className="text-3xl font-display font-bold text-primary">
            {Math.round(data.avgFinalMatchScore * 100)}%
          </div>
          <div className="text-xs font-mono text-muted-foreground mt-1">Avg Match Score</div>
        </div>
        <div className="bg-card/40 border border-border/30 rounded-xl p-4 text-center">
          <div className="text-3xl font-display font-bold text-success">
            {Math.round(data.avgCloseProbability * 100)}%
          </div>
          <div className="text-xs font-mono text-muted-foreground mt-1">Avg Close Probability</div>
        </div>
      </div>
      {data.topJobsByMatchCount.length > 0 && (
        <div>
          <div className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-3">Top Matched Jobs</div>
          <div className="space-y-2">
            {data.topJobsByMatchCount.map((job, i) => (
              <div key={job.jobId} className="flex items-center justify-between p-3 rounded-xl bg-card/40 border border-border/30">
                <div>
                  <div className="text-sm font-medium text-white">{job.jobTitle}</div>
                  <div className="text-xs text-muted-foreground">{job.company}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-mono font-bold text-primary">{job.matchCount} matches</div>
                  <div className="text-[10px] font-mono text-muted-foreground">avg {Math.round(job.avgScore * 100)}% score</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AutoInsightsPanel({ insights }: { insights: string[] }) {
  if (!insights || insights.length === 0) return null;
  return (
    <div className="glass-panel p-5 rounded-2xl border border-warning/20 bg-warning/5 animate-slide-up" style={{ animationDelay: "0.05s" }}>
      <div className="flex items-center gap-2 mb-4">
        <Lightbulb className="w-5 h-5 text-warning" />
        <h3 className="text-base font-display font-semibold text-white">Auto-Learning Insights</h3>
        <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">— generated from real outcome data</span>
      </div>
      <div className="space-y-2">
        {insights.map((insight, i) => (
          <div key={i} className="flex items-start gap-2 text-sm text-warning/90">
            <span className="mt-0.5 shrink-0 w-1.5 h-1.5 rounded-full bg-warning/60 mt-1.5" />
            {insight}
          </div>
        ))}
      </div>
    </div>
  );
}

function TemplatePerformanceTable({ rows }: { rows: TemplatePerformanceRow[] }) {
  if (!rows || rows.length === 0) return null;
  const hasOutcomes = rows.some((r) => r.contacted > 0);
  return (
    <div className="glass-panel p-6 rounded-2xl animate-slide-up" style={{ animationDelay: "0.17s" }}>
      <div className="flex items-center gap-2 mb-4">
        <Target className="w-5 h-5 text-primary" />
        <h3 className="text-lg font-display font-semibold text-white">Template Performance</h3>
        <span className="text-xs text-muted-foreground">— conversion funnel per role template</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b border-border/30">
              <th className="text-left py-2 pr-3 font-mono uppercase text-[10px]">Template</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Imported</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Promoted</th>
              {hasOutcomes && (
                <>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Contacted</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Replied</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Booked</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Placed</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Import→Booked</th>
                </>
              )}
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Avg Qual</th>
              <th className="text-right py-2 pl-2 font-mono uppercase text-[10px]">Best Combo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.templateId} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                <td className="py-2 pr-3 text-white font-medium max-w-[160px] truncate" title={row.templateName}>
                  {row.templateName}
                </td>
                <td className="py-2 px-2 text-right font-mono text-muted-foreground">{row.imported}</td>
                <td className="py-2 px-2 text-right font-mono">
                  <span className={clsx(row.promoted > 0 ? "text-primary" : "text-muted-foreground")}>
                    {row.promoted}
                  </span>
                </td>
                {hasOutcomes && (
                  <>
                    <td className="py-2 px-2 text-right font-mono">
                      <span className={clsx(row.contacted > 0 ? "text-primary" : "text-muted-foreground")}>
                        {row.contacted}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      <span className={clsx(row.replied > 0 ? "text-success" : "text-muted-foreground")}>
                        {row.replied}
                        {row.repliedRate > 0 && (
                          <span className="text-muted-foreground text-[10px] ml-1">({row.repliedRate}%)</span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      <span className={clsx(row.booked > 0 ? "text-success" : "text-muted-foreground")}>
                        {row.booked}
                        {row.bookedRate > 0 && (
                          <span className="text-muted-foreground text-[10px] ml-1">({row.bookedRate}%)</span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      <span className={clsx(row.placed > 0 ? "text-purple-400" : "text-muted-foreground")}>
                        {row.placed}
                        {row.placedRate > 0 && (
                          <span className="text-muted-foreground text-[10px] ml-1">({row.placedRate}%)</span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      <span className={clsx(
                        row.importToBookedRate >= 20 ? "text-success" :
                        row.importToBookedRate >= 10 ? "text-warning" : "text-muted-foreground"
                      )}>
                        {row.importToBookedRate}%
                      </span>
                    </td>
                  </>
                )}
                <td className="py-2 px-2 text-right font-mono text-white">{row.avgQualScore}</td>
                <td className="py-2 pl-2 text-right font-mono text-[10px]">
                  {row.bestCombo ? (
                    <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                      {row.bestCombo}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HookChannelSection({ rows }: { rows: TemplatePerformanceRow[] }) {
  const templatesWithMatrix = rows.filter((r) => r.hookChannelMatrix && r.hookChannelMatrix.length > 0);
  if (templatesWithMatrix.length === 0) return null;

  return (
    <div className="glass-panel p-6 rounded-2xl animate-slide-up" style={{ animationDelay: "0.22s" }}>
      <div className="flex items-center gap-2 mb-5">
        <Zap className="w-5 h-5 text-warning" />
        <h3 className="text-lg font-display font-semibold text-white">Hook × Channel Matrix</h3>
        <span className="text-xs text-muted-foreground">— which combinations drive bookings per template</span>
      </div>
      <div className="space-y-6">
        {templatesWithMatrix.map((tpl) => (
          <div key={tpl.templateId}>
            <div className="text-sm font-medium text-white mb-2 font-display">{tpl.templateName}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {tpl.hookChannelMatrix.slice(0, 6).map((entry, i) => {
                const isTop = i === 0 && entry.booked > 0;
                return (
                  <div
                    key={`${entry.hook}-${entry.channel}`}
                    className={clsx(
                      "p-3 rounded-xl border text-xs",
                      isTop
                        ? "bg-success/10 border-success/20"
                        : "bg-card/40 border-border/40"
                    )}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className={clsx("font-medium", isTop ? "text-success" : "text-white")}>
                        {entry.hook}
                      </span>
                      <span className={clsx(
                        "text-[10px] font-mono px-1.5 py-0.5 rounded",
                        entry.confidence === "high" ? "bg-success/20 text-success" :
                        entry.confidence === "medium" ? "bg-warning/20 text-warning" :
                        "bg-secondary text-muted-foreground"
                      )}>
                        {entry.confidence}
                      </span>
                    </div>
                    <div className="text-muted-foreground mb-2">via <span className="text-white">{entry.channel}</span></div>
                    <div className="flex justify-between text-[10px] font-mono">
                      <span className="text-muted-foreground">{entry.count} outcomes</span>
                      <span className={clsx(entry.booked > 0 ? "text-success" : "text-muted-foreground")}>
                        {entry.booked} booked ({entry.conversionRate}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function QueryFunnelScoreboard({ rows }: { rows: BucketScoreboardRow[] }) {
  const hasData = rows.some((r) => r.totalFound > 0);
  if (!hasData) return null;
  const hasOutcomes = rows.some((r) => (r.contacted ?? 0) > 0);
  return (
    <div className="glass-panel p-6 rounded-2xl animate-slide-up" style={{ animationDelay: "0.15s" }}>
      <div className="flex items-center gap-2 mb-4">
        <BarChart3 className="w-5 h-5 text-primary" />
        <h3 className="text-lg font-display font-semibold text-white">Query Conversion Funnel</h3>
        <span className="text-xs text-muted-foreground">— full pipeline: found → qualified → promoted → contacted → replied → call booked</span>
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
              {hasOutcomes && (
                <>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Contacted %</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Replied %</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Call Booked %</th>
                </>
              )}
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
                {hasOutcomes && (
                  <>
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
                  </>
                )}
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

function QueryScoreboardByQueryTable({ rows }: { rows: QueryScoreboardRow[] }) {
  if (!rows || rows.length === 0) return null;
  const hasOutcomes = rows.some((r) => (r.contacted ?? 0) > 0);
  return (
    <div className="glass-panel p-6 rounded-2xl animate-slide-up" style={{ animationDelay: "0.2s" }}>
      <div className="flex items-center gap-2 mb-4">
        <BarChart3 className="w-5 h-5 text-warning" />
        <h3 className="text-lg font-display font-semibold text-white">Query-Level Attribution</h3>
        <span className="text-xs text-muted-foreground">— per-search-query conversion (top 20 by volume)</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b border-border/30">
              <th className="text-left py-2 pr-3 font-mono uppercase text-[10px]">Query</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Found</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Qual %</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Staged</th>
              <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Promoted %</th>
              {hasOutcomes && (
                <>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Contacted %</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Replied %</th>
                  <th className="text-right py-2 px-2 font-mono uppercase text-[10px]">Call Booked %</th>
                </>
              )}
              <th className="text-right py-2 pl-2 font-mono uppercase text-[10px]">Rejected %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.query} className="border-b border-border/20 hover:bg-secondary/20 transition-colors">
                <td className="py-2 pr-3 text-white font-medium max-w-[200px] truncate font-mono text-[10px]" title={row.query}>{row.query}</td>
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
                {hasOutcomes && (
                  <>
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
                  </>
                )}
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

export default function Intel() {
  const { data: stats, isLoading } = useGetStats();

  if (isLoading) {
    return (
      <Layout>
        <div className="h-full flex items-center justify-center">
          <Activity className="w-8 h-8 text-primary animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (!stats) return <Layout><div className="p-8 text-white">No intel available.</div></Layout>;

  const outcomeData = Object.entries(stats.outcomeBreakdown).map(([name, value]) => ({
    name: name.replace('_', ' ').toUpperCase(),
    value
  })).sort((a, b) => b.value - a.value);

  const StatBox = ({ title, value, icon: Icon, colorClass }: any) => (
    <div className="glass-panel p-6 rounded-2xl relative overflow-hidden group">
      <div className={`absolute -right-6 -top-6 w-24 h-24 rounded-full blur-2xl opacity-20 group-hover:opacity-40 transition-opacity bg-${colorClass.split('-')[1]}-500`} />
      <div className="flex items-center gap-4 mb-4">
        <div className={`p-3 rounded-xl bg-card border border-border/50 ${colorClass}`}>
          <Icon className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-mono font-medium text-muted-foreground uppercase tracking-wider">{title}</h3>
      </div>
      <div className="text-4xl font-display font-bold text-white data-number">{value}</div>
    </div>
  );

  return (
    <Layout>
      <div className="max-w-6xl mx-auto pb-12 space-y-8">
        
        <div className="mb-2">
          <h1 className="text-3xl font-display font-bold text-white mb-2">Market Intelligence</h1>
          <p className="text-muted-foreground">Aggregated telemetry from outreach operations.</p>
        </div>

        {/* KPI Dashboard */}
        {(stats as any).kpiDashboard && (
          <KpiDashboardPanel kpi={(stats as any).kpiDashboard} />
        )}

        {/* Auto-Learning Insights — amber callout at the top */}
        {stats.autoInsights && stats.autoInsights.length > 0 && (
          <AutoInsightsPanel insights={stats.autoInsights} />
        )}

        {/* Top KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 animate-fade-in">
          <StatBox title="Total Tracked" value={stats.totalCandidates} icon={Users} colorClass="text-blue-400" />
          <StatBox title="Contact Now" value={stats.contactNow} icon={PhoneCall} colorClass="text-success" />
          <StatBox title="Warm Up" value={stats.warmUp} icon={ThermometerSun} colorClass="text-warning" />
          <StatBox title="Placements" value={stats.placed} icon={Briefcase} colorClass="text-purple-400" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-slide-up" style={{animationDelay: "0.1s"}}>
          
          {/* Chart Area */}
          <div className="lg:col-span-2 glass-panel p-6 rounded-2xl flex flex-col h-[400px]">
            <h3 className="text-lg font-display font-semibold text-white mb-6">Outcome Distribution</h3>
            <div className="flex-1 w-full min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={outcomeData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                  <XAxis 
                    dataKey="name" 
                    tick={{ fill: '#9CA3AF', fontSize: 10, fontFamily: 'monospace' }} 
                    axisLine={false} 
                    tickLine={false}
                    angle={-45}
                    textAnchor="end"
                  />
                  <YAxis 
                    tick={{ fill: '#9CA3AF', fontSize: 10, fontFamily: 'monospace' }} 
                    axisLine={false} 
                    tickLine={false} 
                  />
                  <Tooltip 
                    cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                    contentStyle={{ backgroundColor: '#111827', borderColor: '#1F2937', borderRadius: '12px', color: '#fff', fontFamily: 'monospace', fontSize: '12px' }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {outcomeData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={index === 0 ? 'hsl(189, 94%, 43%)' : 'hsl(220, 25%, 30%)'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Failure Patterns */}
          <div className="glass-panel p-6 rounded-2xl flex flex-col h-[400px]">
             <h3 className="text-lg font-display font-semibold text-white mb-4 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-warning" /> Failure Patterns
            </h3>
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-3">
              {stats.failurePatterns.map((fp, i) => (
                <div key={i} className="bg-card/50 border border-border/50 rounded-xl p-3">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-sm font-medium text-white truncate pr-2">{fp.pattern}</span>
                    <span className="text-xs font-mono bg-destructive/20 text-destructive px-1.5 py-0.5 rounded">{fp.count}</span>
                  </div>
                  <div className="w-full bg-secondary rounded-full h-1.5">
                    <div className="bg-destructive h-1.5 rounded-full" style={{ width: `${fp.percentage}%` }} />
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-1 text-right font-mono">{fp.percentage.toFixed(1)}%</div>
                </div>
              ))}
              {stats.failurePatterns.length === 0 && (
                <div className="text-center text-muted-foreground text-sm py-10">No significant patterns detected.</div>
              )}
            </div>
          </div>

        </div>

        {/* Template Performance */}
        {stats.templatePerformance && stats.templatePerformance.length > 0 && (
          <TemplatePerformanceTable rows={stats.templatePerformance} />
        )}

        {/* Hook × Channel Matrix */}
        {stats.templatePerformance && stats.templatePerformance.length > 0 && (
          <HookChannelSection rows={stats.templatePerformance} />
        )}

        {/* Query Conversion Funnel */}
        {stats.queryScoreboard && <QueryFunnelScoreboard rows={stats.queryScoreboard} />}

        {/* Per-Query Attribution */}
        {stats.queryScoreboardByQuery && <QueryScoreboardByQueryTable rows={stats.queryScoreboardByQuery} />}

        {/* Park Reasons + Match Performance — side by side when both available */}
        {((stats as any).parkReasonsBreakdown?.length > 0 || (stats as any).matchPerformance) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {(stats as any).parkReasonsBreakdown?.length > 0 && (
              <ParkReasonsPanel data={(stats as any).parkReasonsBreakdown} />
            )}
            {(stats as any).matchPerformance && (
              <MatchPerformancePanel data={(stats as any).matchPerformance} />
            )}
          </div>
        )}

        {/* Opportunity Intel */}
        {(stats as any).topOpportunities && (stats as any).topOpportunities.length > 0 && (
          <div className="glass-panel p-6 rounded-2xl animate-slide-up border border-primary/10" style={{ animationDelay: "0.18s" }}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-primary" />
                <h3 className="text-lg font-display font-semibold text-white">Top EV Opportunities</h3>
              </div>
              <Link href="/opportunities" className="text-xs text-primary hover:underline font-mono">View all →</Link>
            </div>
            <div className="space-y-2">
              {stats.topOpportunities.slice(0, 5).map((opp: { id: number; candidateId: number; company?: string | null; expectedValue: number; opportunityScore: number; confidenceLevel: string; decisionSentence?: string | null }) => (
                <div key={opp.id} className="flex items-center justify-between p-3 rounded-xl border border-border/30 bg-card/20 hover:bg-card/40 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-muted-foreground font-mono">Candidate #{opp.candidateId}{opp.company ? ` → ${opp.company}` : ""}</div>
                    {opp.decisionSentence && (
                      <div className="text-xs text-white/70 mt-0.5 truncate">{opp.decisionSentence}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-3">
                    <span className={clsx("text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full border",
                      opp.confidenceLevel === "high" ? "text-green-400 border-green-400/30 bg-green-400/10" :
                      opp.confidenceLevel === "medium" ? "text-yellow-400 border-yellow-400/30 bg-yellow-400/10" :
                      "text-red-400 border-red-400/30 bg-red-400/10"
                    )}>{opp.confidenceLevel}</span>
                    <span className="text-sm font-bold font-mono text-green-400">€{Math.round(opp.expectedValue / 1000)}k</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Company Truth Leaderboard + Reengagement Stats */}
        {(stats.companyTruthLeaderboard?.length > 0 || stats.reengagementStats) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-slide-up" style={{ animationDelay: "0.19s" }}>
            {stats.companyTruthLeaderboard && stats.companyTruthLeaderboard.length > 0 && (
              <div className="glass-panel p-5 rounded-2xl border border-border/50">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-primary" />
                    <h3 className="text-base font-display font-semibold text-white">Company Truth Leaderboard</h3>
                  </div>
                  <Link href="/opportunities?tab=companies" className="text-xs text-primary hover:underline font-mono">View all →</Link>
                </div>
                <div className="space-y-2">
                  {stats.companyTruthLeaderboard.slice(0, 5).map((c: { id: number; company: string; responseSpeedScore: number; freelancerFitScore: number; silentHighPerformerFitScore: number }) => (
                    <div key={c.id} className="flex items-center justify-between text-xs">
                      <span className="text-white font-medium">{c.company}</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-green-400">{Math.round(c.responseSpeedScore * 100)}% speed</span>
                        <span className="font-mono text-purple-400">{Math.round(c.silentHighPerformerFitScore * 100)}% SHP fit</span>
                      </div>
                    </div>
                  ))}
                </div>
                {stats.bestForSilentHighPerformers && stats.bestForSilentHighPerformers.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-border/30">
                    <div className="text-[10px] font-mono text-muted-foreground uppercase mb-2">Best for Silent High Performers</div>
                    {stats.bestForSilentHighPerformers.map((c: { company: string; score: number }, i: number) => (
                      <div key={i} className="flex items-center justify-between text-xs mb-1">
                        <span className="text-white">{c.company}</span>
                        <span className="font-mono text-purple-400">{Math.round(c.score * 100)}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {stats.reengagementStats && (
              <div className="glass-panel p-5 rounded-2xl border border-border/50">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-yellow-400" />
                    <h3 className="text-base font-display font-semibold text-white">Reengagement Engine</h3>
                  </div>
                  <Link href="/opportunities?tab=reengage" className="text-xs text-primary hover:underline font-mono">View all →</Link>
                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="text-center">
                      <div className="text-2xl font-bold font-mono text-white">{stats.reengagementStats.total}</div>
                      <div className="text-[10px] font-mono text-muted-foreground uppercase">Suggestions</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold font-mono text-primary">{stats.reengagementStats.acted}</div>
                      <div className="text-[10px] font-mono text-muted-foreground uppercase">Acted On</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold font-mono text-green-400">{stats.reengagementStats.conversionRate}%</div>
                      <div className="text-[10px] font-mono text-muted-foreground uppercase">Conversion</div>
                    </div>
                  </div>
                  {stats.reengagementStats.total === 0 && (
                    <p className="text-xs text-muted-foreground text-center">
                      Use the Opportunities page to run reanimation on parked candidates.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Behavioral Intelligence Section */}
        {stats && (stats.phaseDistribution || stats.feedRankingFormula || (stats.hookPerformance && stats.hookPerformance.length > 0)) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

            {/* Phase Distribution */}
            {stats.phaseDistribution && Object.keys(stats.phaseDistribution).length > 0 && (
              <div className="glass-panel p-6 rounded-2xl animate-slide-up border border-primary/10" style={{ animationDelay: "0.26s" }}>
                <div className="flex items-center gap-2 mb-5">
                  <Brain className="w-5 h-5 text-primary" />
                  <h3 className="text-lg font-display font-semibold text-white">Phase Distribution</h3>
                  <span className="text-xs text-muted-foreground">— pre-conversion arc</span>
                </div>
                <div className="space-y-2">
                  {(["Switching", "Exploration", "Curiosity", "Friction", "Stable"] as const).map((phase) => {
                    const count = stats.phaseDistribution![phase] ?? 0;
                    const total = Object.values(stats.phaseDistribution!).reduce((a, b) => a + b, 0);
                    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                    const phaseColor: Record<string, string> = {
                      Switching: "bg-success", Exploration: "bg-primary", Curiosity: "bg-warning",
                      Friction: "bg-orange-400", Stable: "bg-slate-500",
                    };
                    return (
                      <div key={phase} className="flex items-center gap-3">
                        <div className="w-20 text-xs text-muted-foreground text-right shrink-0">{phase}</div>
                        <div className="flex-1 h-2 rounded-full bg-secondary">
                          <div className={clsx("h-2 rounded-full transition-all", phaseColor[phase])} style={{ width: `${pct}%` }} />
                        </div>
                        <div className="w-14 text-right text-xs font-mono text-white">{count} <span className="text-muted-foreground">({pct}%)</span></div>
                      </div>
                    );
                  })}
                </div>

                {stats.feedRankingFormula && (
                  <div className="mt-4 pt-4 border-t border-border/20">
                    <div className="flex items-center gap-2 mb-2">
                      <Sigma className="w-3.5 h-3.5 text-muted-foreground" />
                      <span className="text-xs font-mono text-muted-foreground uppercase tracking-wider">Feed Ranking Formula</span>
                    </div>
                    <code className="text-[10px] font-mono text-primary/80 break-all">
                      {stats.feedRankingFormula}
                    </code>
                  </div>
                )}
              </div>
            )}

            {/* Hook Performance per Phase */}
            {stats.hookPerformance && stats.hookPerformance.length > 0 && (
              <div className="glass-panel p-6 rounded-2xl animate-slide-up" style={{ animationDelay: "0.28s" }}>
                <div className="flex items-center gap-2 mb-5">
                  <TrendingUp className="w-5 h-5 text-warning" />
                  <h3 className="text-lg font-display font-semibold text-white">Hook Performance</h3>
                  <span className="text-xs text-muted-foreground">— by phase</span>
                </div>

                {stats.bestHookPerPhase && Object.keys(stats.bestHookPerPhase).length > 0 && (
                  <div className="mb-4 flex flex-wrap gap-2">
                    {Object.entries(stats.bestHookPerPhase).map(([phase, hook]) =>
                      hook ? (
                        <div key={phase} className="px-2 py-1 rounded-lg bg-card/50 border border-border/30 text-xs">
                          <span className="text-muted-foreground">{phase}: </span>
                          <span className="text-white font-medium">{hook}</span>
                        </div>
                      ) : null
                    )}
                  </div>
                )}

                <div className="space-y-2 overflow-y-auto max-h-52">
                  {stats.hookPerformance.slice(0, 8).map((row: HookPerformanceRow, i: number) => (
                    <div key={i} className="flex items-center gap-2 p-2 rounded-lg bg-card/30 border border-border/20 text-xs">
                      <div className="flex-1 min-w-0">
                        <span className="font-medium text-white truncate">{row.hook}</span>
                        <span className="text-muted-foreground ml-1 text-[10px]">/ {row.phase}</span>
                      </div>
                      <div className="flex gap-3 shrink-0 font-mono">
                        <span title="Reply rate" className="text-primary">{row.replyRate}%<span className="text-muted-foreground text-[9px] ml-0.5">reply</span></span>
                        <span title="Booking rate" className={clsx(row.bookingRate >= 30 ? "text-success" : "text-muted-foreground")}>{row.bookingRate}%<span className="text-muted-foreground text-[9px] ml-0.5">book</span></span>
                        <span className={clsx("text-[10px]", row.confidence === "high" ? "text-success" : row.confidence === "medium" ? "text-warning" : "text-slate-500")}>{row.count}×</span>
                      </div>
                    </div>
                  ))}
                </div>

                {stats.hookPerformance.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    Log outcomes with hook tags to see performance data here.
                  </p>
                )}
              </div>
            )}

          </div>
        )}

        {/* Activity Log */}
        <div className="glass-panel p-6 rounded-2xl animate-slide-up" style={{animationDelay: "0.2s"}}>
          <h3 className="text-lg font-display font-semibold text-white mb-6">Recent Operations</h3>
          <div className="space-y-4">
            {stats.recentOutcomes.slice(0, 5).map((outcome) => (
              <div key={outcome.id} className="flex items-center justify-between p-4 rounded-xl border border-border/40 bg-card/30 hover:bg-card/60 transition-colors">
                <div className="flex items-center gap-4">
                  <div className="w-2 h-2 rounded-full bg-primary shadow-[0_0_8px_rgba(0,229,255,0.8)]" />
                  <div>
                    <div className="text-sm font-medium text-white">Target #{outcome.candidateId}</div>
                    <div className="text-xs text-muted-foreground font-mono flex items-center gap-2">
                      Logged {outcome.outcomeType.replace('_', ' ')}
                      {outcome.decisionSource === "template_override" && (
                        <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 text-[10px]">template</span>
                      )}
                      {outcome.decisionSource === "operator_override" && (
                        <span className="px-1.5 py-0.5 rounded bg-warning/10 text-warning border border-warning/20 text-[10px]">operator</span>
                      )}
                      {outcome.decisionSource === "system_default" && (
                        <span className="px-1.5 py-0.5 rounded bg-muted/10 text-muted-foreground border border-border/20 text-[10px]">system</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground font-mono">
                  {formatDistanceToNow(new Date(outcome.createdAt), {addSuffix: true})}
                </div>
              </div>
            ))}
             {stats.recentOutcomes.length === 0 && (
                <div className="text-center text-muted-foreground text-sm py-4">No recent operations.</div>
              )}
          </div>
        </div>

      </div>
    </Layout>
  );
}
