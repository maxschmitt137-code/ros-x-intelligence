import { Layout } from "@/components/Layout";
import { useCreateCandidate, useListRoleTemplates } from "@workspace/api-client-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Target, Save, AlertCircle, Search, Github, Download, Loader2, ChevronDown, ChevronRight, ExternalLink, CheckCircle2, Briefcase } from "lucide-react";
import { clsx } from "clsx";
import { useState } from "react";

const candidateTypes = ["Active Hunter", "Dark Talent", "Passive Builder", "Freelance Contractor", "Upskilling Switcher", "Prestige Seeker", "Security First"] as const;
const candidateStates = ["STABLE", "OPENING", "SWITCHING", "URGENT"] as const;

const formSchema = z.object({
  username: z.string().min(2, "Username is required"),
  fullName: z.string().optional(),
  location: z.string().optional(),
  profileUrl: z.string().url().optional().or(z.literal("")),
  role: z.string().optional(),
  stack: z.string().transform(s => s.split(',').map(i => i.trim()).filter(Boolean)),
  candidateType: z.enum(candidateTypes),
  state: z.enum(candidateStates),
  alphaScore: z.coerce.number().min(0).max(1),
  switchProbability: z.coerce.number().min(0).max(1),
  contactability: z.coerce.number().min(0).max(1),
  hookType: z.string().optional(),
  bestChannel: z.string().optional(),
  notes: z.string().optional(),
});

type FormValues = z.input<typeof formSchema>;

interface SearchBucket {
  key: string;
  label: string;
  description: string;
  queryCount: number;
}

interface GHResult {
  username: string;
  fullName: string | null;
  location: string | null;
  profileUrl: string;
  avatarUrl: string;
  bio: string | null;
  publicRepos: number;
  followers: number;
  email: string | null;
  blog: string | null;
  candidateType: string;
  state: string;
  alphaScore: number;
  switchProbability: number;
  contactability: number;
  outreachPriority: number;
  placementEnergy: number;
  qualificationScore?: number;
  hookType: string;
  bestChannel: string;
  switchReason: string;
  alreadyImported: boolean;
  roleTemplateId?: number | null;
  roleTemplateName?: string | null;
  templateScoreDelta?: number;
  templateScoreBreakdown?: {
    baseQualification: number;
    templateDelta: number;
    finalQualification: number;
    reasons: string[];
  };
}

const BUCKETS_STATIC: SearchBucket[] = [
  { key: "underutilized_freelancers", label: "Underutilized Freelancers", description: "Freelancers with good stack, low visibility, open signal in bio", queryCount: 6 },
  { key: "active_hunters", label: "Active Hunters", description: "Openly looking — fast response, direct outreach works", queryCount: 6 },
  { key: "silent_high_performers", label: "Silent High Performers", description: "Many repos, few followers — substance over visibility", queryCount: 6 },
  { key: "dach_senior_fit", label: "Senior DACH / Nearshore", description: "PHP / TS / Node — freshcells-compatible stack in DACH & nearshore", queryCount: 6 },
  { key: "repo_discovery", label: "Repo Discovery", description: "Find strong builders via active repos — pulls the repo owner", queryCount: 5 },
];

const stateColors: Record<string, string> = {
  URGENT: "text-red-400 bg-red-400/10 border-red-400/30",
  SWITCHING: "text-yellow-400 bg-yellow-400/10 border-yellow-400/30",
  OPENING: "text-blue-400 bg-blue-400/10 border-blue-400/30",
  STABLE: "text-muted-foreground bg-muted/10 border-border/30",
};

const priorityLabel = (p: number) =>
  p >= 0.70 ? { label: "CONTACT NOW", cls: "text-green-400 border-green-400/40 bg-green-400/10" }
  : p >= 0.55 ? { label: "THIS WEEK", cls: "text-blue-400 border-blue-400/40 bg-blue-400/10" }
  : p >= 0.40 ? { label: "WARM UP", cls: "text-yellow-400 border-yellow-400/40 bg-yellow-400/10" }
  : { label: "PARK", cls: "text-muted-foreground border-border/40 bg-muted/10" };

function GitHubSearchSection({ onImported }: { onImported: () => void }) {
  const [selectedBucket, setSelectedBucket] = useState<string>("active_hunters");
  const [selectedQueryIdx, setSelectedQueryIdx] = useState(0);
  const [customQuery, setCustomQuery] = useState("");
  const [useCustom, setUseCustom] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GHResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState<Set<string>>(new Set());
  const [imported, setImported] = useState<Set<string>>(new Set());
  const [lastQuery, setLastQuery] = useState("");
  const [selectedRoleTemplateId, setSelectedRoleTemplateId] = useState<number | null>(null);
  const { data: roleTemplates } = useListRoleTemplates();

  const QUERY_PREVIEWS: Record<string, string[]> = {
    underutilized_freelancers: [
      'freelance developer in:bio location:germany type:user repos:>5 followers:<80',
      'freelance fullstack in:bio location:germany language:typescript repos:>8 followers:<100',
      'contractor in:bio location:germany language:php repos:>5 followers:<80',
      'available for hire in:bio location:germany language:javascript repos:>5',
      'consulting in:bio location:poland language:typescript repos:>6 followers:<90',
      'independent in:bio location:portugal language:javascript repos:>6 followers:<90',
    ],
    active_hunters: [
      '"open to work" in:bio language:typescript type:user',
      '"looking for opportunities" in:bio language:python type:user',
      '"available for work" in:bio language:javascript type:user',
      '"open to opportunities" in:bio location:europe type:user',
      '"seeking" in:bio developer location:germany type:user',
      '"remote work" in:bio language:typescript repos:>5',
    ],
    silent_high_performers: [
      'location:germany language:typescript repos:>20 followers:5..80',
      'location:germany language:php repos:>15 followers:3..60',
      'location:germany language:python repos:>20 followers:5..100',
      'location:poland language:typescript repos:>25 followers:5..80',
      'location:portugal language:javascript repos:>18 followers:5..70',
      'location:spain language:python repos:>20 followers:5..90',
    ],
    dach_senior_fit: [
      'location:germany language:php repos:>10 followers:<150',
      'location:germany language:typescript repos:>12 followers:<150',
      'location:germany language:javascript repos:>15 followers:<150',
      'location:poland language:php repos:>8 followers:<100',
      'location:poland language:typescript repos:>10 followers:<120',
      'location:portugal language:typescript repos:>10 followers:<120',
    ],
    repo_discovery: [
      'language:typescript stars:5..80 pushed:>=2025-01-01 topic:react fork:false archived:false',
      'language:php stars:3..60 pushed:>=2025-01-01 fork:false archived:false',
      'language:javascript stars:5..100 pushed:>=2025-01-01 topic:nodejs fork:false',
      'language:python stars:5..100 pushed:>=2025-01-01 topic:mlops fork:false',
      'language:go stars:3..80 pushed:>=2025-01-01 topic:kubernetes fork:false',
    ],
  };

  const queries = QUERY_PREVIEWS[selectedBucket] ?? [];

  const runSearch = async () => {
    setLoading(true);
    setError(null);
    setResults([]);
    try {
      const body = useCustom
        ? { customQuery, bucket: selectedBucket }
        : { bucket: selectedBucket, queryIndex: selectedQueryIdx };
      const res = await fetch(`${import.meta.env.BASE_URL}api/github-search/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, perPage: 8, ...(selectedRoleTemplateId ? { roleTemplateId: selectedRoleTemplateId } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      setLastQuery(data.query);
      setResults(data.results ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const importCandidate = async (r: GHResult) => {
    setImporting(prev => new Set(prev).add(r.username));
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/github-search/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: r.username, bucket: selectedBucket, sourceQuery: lastQuery, ...(selectedRoleTemplateId ? { roleTemplateId: selectedRoleTemplateId } : {}) }),
      });
      if (!res.ok) {
        const d = await res.json();
        if (res.status === 409) {
          setImported(prev => new Set(prev).add(r.username));
          return;
        }
        throw new Error(d.error);
      }
      setImported(prev => new Set(prev).add(r.username));
      setResults(prev => prev.map(c => c.username === r.username ? { ...c, alreadyImported: true } : c));
      onImported();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(prev => { const s = new Set(prev); s.delete(r.username); return s; });
    }
  };

  const bucket = BUCKETS_STATIC.find(b => b.key === selectedBucket);

  return (
    <div className="glass-panel rounded-2xl overflow-hidden mb-8">
      {/* Header */}
      <div className="p-6 border-b border-border/40 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-1 h-full bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.8)]" />
        <div className="flex items-center gap-3 mb-1">
          <Github className="w-5 h-5 text-green-400" />
          <h3 className="text-lg font-display font-semibold text-white">GitHub Radar</h3>
          <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-green-400/10 text-green-400 border border-green-400/30">LIVE</span>
        </div>
        <p className="text-sm text-muted-foreground ml-8">Search real GitHub profiles. Score them. Import into your pipeline.</p>
      </div>

      <div className="p-6 space-y-5">
        {/* Bucket selector */}
        <div>
          <label className="block text-xs font-mono font-medium text-muted-foreground mb-2 uppercase tracking-wider">Search Bucket</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {BUCKETS_STATIC.map(b => (
              <button
                key={b.key}
                onClick={() => { setSelectedBucket(b.key); setSelectedQueryIdx(0); setResults([]); }}
                className={clsx(
                  "text-left p-3 rounded-xl border transition-all",
                  selectedBucket === b.key
                    ? "border-green-400/50 bg-green-400/10 text-white"
                    : "border-border/40 bg-secondary/20 text-muted-foreground hover:border-border"
                )}
              >
                <div className="text-sm font-medium">{b.label}</div>
                <div className="text-xs opacity-70 mt-0.5">{b.description}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Query selector */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-mono font-medium text-muted-foreground uppercase tracking-wider">Query</label>
            <button
              onClick={() => { setUseCustom(p => !p); }}
              className="text-xs text-primary hover:text-primary/80 font-mono"
            >
              {useCustom ? "← Use preset" : "Custom query →"}
            </button>
          </div>
          {useCustom ? (
            <input
              value={customQuery}
              onChange={e => setCustomQuery(e.target.value)}
              className="w-full bg-secondary/30 border border-border/60 rounded-xl px-4 py-2.5 text-white font-mono text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/50"
              placeholder='e.g. "open to work" in:bio language:rust location:germany'
            />
          ) : (
            <div className="space-y-1.5">
              {queries.map((q, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedQueryIdx(i)}
                  className={clsx(
                    "w-full text-left px-3 py-2 rounded-lg border text-xs font-mono transition-all",
                    selectedQueryIdx === i
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border/30 bg-secondary/10 text-muted-foreground hover:border-border/60 hover:text-white"
                  )}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Role Template context */}
        {(roleTemplates ?? []).length > 0 && (
          <div>
            <label className="block text-xs font-mono font-medium text-muted-foreground mb-2 uppercase tracking-wider flex items-center gap-1.5">
              <Briefcase className="w-3 h-3" /> Role Context <span className="text-[10px] text-muted-foreground/60 normal-case">(optional — filters by min qual score + reject terms)</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedRoleTemplateId(null)}
                className={clsx(
                  "text-xs px-3 py-1.5 rounded-lg border transition-all",
                  selectedRoleTemplateId === null
                    ? "border-border bg-secondary text-white"
                    : "border-border/30 bg-secondary/20 text-muted-foreground hover:border-border hover:text-white"
                )}
              >
                No filter
              </button>
              {(roleTemplates ?? []).map(t => (
                <button
                  key={t.id}
                  onClick={() => setSelectedRoleTemplateId(selectedRoleTemplateId === t.id ? null : t.id)}
                  className={clsx(
                    "text-xs px-3 py-1.5 rounded-lg border transition-all",
                    selectedRoleTemplateId === t.id
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border/30 bg-secondary/20 text-muted-foreground hover:border-border hover:text-white"
                  )}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Run button */}
        <button
          onClick={runSearch}
          disabled={loading}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-green-500 hover:bg-green-400 text-black font-bold transition-all disabled:opacity-50 shadow-[0_0_20px_rgba(34,197,94,0.3)]"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          {loading ? "Scanning GitHub..." : "Run Search"}
        </button>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        {/* Results */}
        {results.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <span className="text-xs font-mono text-muted-foreground">Query:</span>
              <code className="text-xs text-primary bg-primary/10 px-2 py-0.5 rounded">{lastQuery}</code>
              {selectedRoleTemplateId && roleTemplates && (
                <span className="flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded bg-warning/10 border border-warning/30 text-warning">
                  <span className="w-1.5 h-1.5 rounded-full bg-warning inline-block" />
                  {roleTemplates.find(t => t.id === selectedRoleTemplateId)?.name ?? "Template"}
                </span>
              )}
              <span className="text-xs text-muted-foreground ml-auto">{results.length} profiles scored</span>
            </div>
            <div className="space-y-3">
              {results.map(r => {
                const p = priorityLabel(r.outreachPriority);
                const isImported = r.alreadyImported || imported.has(r.username);
                const isImporting = importing.has(r.username);
                return (
                  <div key={r.username} className={clsx(
                    "flex items-start gap-4 p-4 rounded-xl border transition-all",
                    isImported ? "border-green-400/20 bg-green-400/5" : "border-border/40 bg-secondary/20"
                  )}>
                    <img src={r.avatarUrl} alt={r.username} className="w-10 h-10 rounded-full shrink-0 object-cover" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="font-semibold text-white text-sm">{r.fullName ?? r.username}</span>
                        <span className="text-xs text-muted-foreground font-mono">@{r.username}</span>
                        <span className={clsx("text-xs font-mono px-1.5 py-0.5 rounded border", stateColors[r.state] ?? stateColors.STABLE)}>{r.state}</span>
                        <span className={clsx("text-xs font-mono px-1.5 py-0.5 rounded border", p.cls)}>{p.label}</span>
                      </div>
                      {r.location && <div className="text-xs text-muted-foreground mb-1">📍 {r.location}</div>}
                      {r.bio && <div className="text-xs text-muted-foreground/80 italic mb-2 line-clamp-1">"{r.bio}"</div>}
                      <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground flex-wrap">
                        <span>PE <span className="text-white">{r.placementEnergy}</span></span>
                        <span>α <span className="text-white">{(r.alphaScore * 100).toFixed(0)}%</span></span>
                        <span>↕ <span className="text-white">{(r.switchProbability * 100).toFixed(0)}%</span></span>
                        <span>📬 <span className="text-white">{(r.contactability * 100).toFixed(0)}%</span></span>
                        {r.qualificationScore != null && (
                          <span>
                            Qual <span className="text-white">{r.qualificationScore}</span>
                            {r.templateScoreDelta != null && (
                              <span className={clsx("ml-1 text-[10px]",
                                r.templateScoreDelta > 0 ? "text-green-400" :
                                r.templateScoreDelta < 0 ? "text-red-400" : "text-muted-foreground"
                              )}>
                                ({r.templateScoreDelta > 0 ? "+" : ""}{r.templateScoreDelta} tpl)
                              </span>
                            )}
                          </span>
                        )}
                        <span className="text-muted-foreground/60">{r.publicRepos} repos · {r.followers} followers</span>
                      </div>
                      {/* Template score breakdown reasons */}
                      {r.templateScoreBreakdown && r.templateScoreDelta != null && (
                        <div className="mt-1.5 flex items-center gap-2 text-[10px] font-mono">
                          <span className="text-muted-foreground">Base: {r.templateScoreBreakdown.baseQualification}</span>
                          <span className="text-muted-foreground">→</span>
                          <span className={clsx(
                            r.templateScoreDelta > 0 ? "text-green-400" :
                            r.templateScoreDelta < 0 ? "text-red-400" : "text-muted-foreground"
                          )}>
                            {r.templateScoreDelta > 0 ? "+" : ""}{r.templateScoreDelta} tpl
                          </span>
                          <span className="text-muted-foreground">→</span>
                          <span className="text-white">Final: {r.templateScoreBreakdown.finalQualification}</span>
                          {r.templateScoreBreakdown.reasons.length > 0 && (
                            <span className="text-muted-foreground/60 ml-1 truncate max-w-[180px]" title={r.templateScoreBreakdown.reasons.join("; ")}>
                              {r.templateScoreBreakdown.reasons[0]}{r.templateScoreBreakdown.reasons.length > 1 ? ` +${r.templateScoreBreakdown.reasons.length - 1}` : ""}
                            </span>
                          )}
                        </div>
                      )}
                      {r.switchReason && r.switchReason !== "No explicit signal" && (
                        <div className="text-xs text-yellow-400/80 mt-1">⚡ {r.switchReason}</div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <a href={r.profileUrl} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-white">
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {isImported ? (
                        <div className="flex items-center gap-1 text-xs text-green-400 font-mono">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Imported
                        </div>
                      ) : (
                        <button
                          onClick={() => importCandidate(r)}
                          disabled={isImporting}
                          className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-primary/20 hover:bg-primary/30 text-primary border border-primary/30 font-mono transition-all disabled:opacity-50"
                        >
                          {isImporting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                          Import
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Scout() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const createMutation = useCreateCandidate();
  const [showManual, setShowManual] = useState(false);

  const { register, handleSubmit, formState: { errors, isSubmitting }, watch } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      candidateType: "Dark Talent",
      state: "STABLE",
      alphaScore: 0.5,
      switchProbability: 0.2,
      contactability: 0.5,
      stack: ""
    }
  });

  const onSubmit = (data: any) => {
    createMutation.mutate({ data }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
        queryClient.invalidateQueries({ queryKey: ["/api/intel/stats"] });
        setLocation("/");
      }
    });
  };

  const handleImported = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
    queryClient.invalidateQueries({ queryKey: ["/api/intel/stats"] });
  };

  const inputClass = "w-full bg-secondary/30 border border-border/60 rounded-xl px-4 py-2.5 text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/50 transition-all";
  const InputLabel = ({ label, required }: { label: string, required?: boolean }) => (
    <label className="block text-xs font-mono font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">
      {label} {required && <span className="text-primary">*</span>}
    </label>
  );

  return (
    <Layout>
      <div className="max-w-4xl mx-auto pb-12">
        <div className="mb-8">
          <h1 className="text-3xl font-display font-bold text-white mb-2">Scout</h1>
          <p className="text-muted-foreground">Search real GitHub profiles or inject a candidate manually.</p>
        </div>

        <GitHubSearchSection onImported={handleImported} />

        {/* Manual entry toggle */}
        <button
          onClick={() => setShowManual(p => !p)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-white mb-6 transition-colors font-mono"
        >
          {showManual ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          Manual entry — inject profile without GitHub
        </button>

        {showManual && (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8 animate-fade-in">
            <div className="glass-panel p-6 rounded-2xl space-y-6 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)]" />
              <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
                <Target className="w-5 h-5 text-blue-500" /> Identity Matrix
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <InputLabel label="Username" required />
                  <input {...register("username")} className={inputClass} placeholder="jdoe_dev" />
                  {errors.username && <p className="text-destructive text-xs mt-1">{errors.username.message}</p>}
                </div>
                <div>
                  <InputLabel label="Full Name" />
                  <input {...register("fullName")} className={inputClass} placeholder="Jane Doe" />
                </div>
                <div>
                  <InputLabel label="Role" />
                  <input {...register("role")} className={inputClass} placeholder="Senior Backend Engineer" />
                </div>
                <div>
                  <InputLabel label="Location" />
                  <input {...register("location")} className={inputClass} placeholder="Berlin, DE" />
                </div>
                <div className="md:col-span-2">
                  <InputLabel label="Profile URL" />
                  <input {...register("profileUrl")} className={inputClass} placeholder="https://github.com/..." />
                </div>
              </div>
            </div>

            <div className="glass-panel p-6 rounded-2xl space-y-6 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-primary shadow-[0_0_10px_rgba(0,229,255,0.8)]" />
              <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
                <Target className="w-5 h-5 text-primary" /> Market Variables
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="md:col-span-2">
                  <InputLabel label="Tech Stack (comma separated)" />
                  <input {...register("stack")} className={inputClass} placeholder="React, TypeScript, PostgreSQL" />
                </div>
                <div>
                  <InputLabel label="Archetype" />
                  <select {...register("candidateType")} className={clsx(inputClass, "appearance-none")}>
                    {candidateTypes.map(t => <option key={t} value={t} className="bg-card text-white">{t}</option>)}
                  </select>
                </div>
                <div>
                  <InputLabel label="Market State" />
                  <select {...register("state")} className={clsx(inputClass, "appearance-none")}>
                    {candidateStates.map(t => <option key={t} value={t} className="bg-card text-white">{t}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-6 pt-4 border-t border-border/40">
                {[
                  { name: "alphaScore", label: "Alpha Quality Score" },
                  { name: "switchProbability", label: "Switch Probability" },
                  { name: "contactability", label: "Contactability" },
                ].map(slider => (
                  <div key={slider.name}>
                    <div className="flex justify-between items-center mb-2">
                      <InputLabel label={slider.label} />
                      <span className="font-mono text-sm text-white">
                        {Math.round((watch(slider.name as keyof FormValues) as number || 0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range" min="0" max="1" step="0.05"
                      {...register(slider.name as any)}
                      className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-secondary"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel p-6 rounded-2xl space-y-6 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.8)]" />
              <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
                <Target className="w-5 h-5 text-purple-500" /> Execution Vector
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <InputLabel label="Best Channel" />
                  <input {...register("bestChannel")} className={inputClass} placeholder="GitHub DM" />
                </div>
                <div>
                  <InputLabel label="Hook Type" />
                  <input {...register("hookType")} className={inputClass} placeholder="work_recognition" />
                </div>
                <div className="md:col-span-2">
                  <InputLabel label="Recon Notes" />
                  <textarea {...register("notes")} rows={3} className={clsx(inputClass, "resize-none")} placeholder="Bio signal, switch reason..." />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 pt-2">
              <button
                type="submit"
                disabled={isSubmitting || createMutation.isPending}
                className="px-8 py-3.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-lg shadow-[0_0_20px_rgba(0,229,255,0.3)] transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {isSubmitting || createMutation.isPending ? <Loader2 className="animate-spin w-5 h-5" /> : <Save className="w-5 h-5" />}
                Inject Profile
              </button>
              {createMutation.isError && (
                <div className="flex items-center gap-2 text-destructive text-sm">
                  <AlertCircle className="w-4 h-4" /> Entry rejected. Check fields.
                </div>
              )}
            </div>
          </form>
        )}
      </div>
    </Layout>
  );
}
