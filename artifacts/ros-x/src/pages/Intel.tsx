import { Layout } from "@/components/Layout";
import { useGetStats } from "@workspace/api-client-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { Users, PhoneCall, ThermometerSun, Briefcase, Activity, AlertTriangle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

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

  // Format data for Recharts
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
                    <div className="text-xs text-muted-foreground font-mono">Logged {outcome.outcomeType.replace('_', ' ')}</div>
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
