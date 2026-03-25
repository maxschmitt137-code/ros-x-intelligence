import { Layout } from "@/components/Layout";
import { useCreateCandidate, useListRoleTemplates } from "@workspace/api-client-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Target, Save, AlertCircle, Search, Github, Download, Loader2, ChevronDown, ChevronRight,
  ExternalLink, CheckCircle2, Briefcase, Settings, ToggleLeft, ToggleRight, Globe, X,
} from "lucide-react";
import { clsx } from "clsx";
import { useState, useEffect } from "react";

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

// ─── Types ────────────────────────────────────────────────────────────────────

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
  avatarUrl: string | null;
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

interface MultiSourceResult {
  username: string;
  fullName: string | null;
  location: string | null;
  profileUrl: string;
  avatarUrl: string | null;
  bio: string | null;
  email: string | null;
  stack: string[];
  importedFrom: string;
  sourceReputation: number;
  sourceTags: string[];
  qualificationScore: number;
  confidenceLevel: "low" | "medium" | "high";
  switchProbability: number;
  contactability: number;
  alphaScore: number;
  outreachPriority: number;
  candidateType: string;
  state: string;
  alreadyImported: boolean;
  hookType: string;
  bestChannel: string;
  switchReason: string;
}

interface DataSource {
  key: string;
  label: string;
  badge: string;
  enabled: boolean;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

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

const sourceBadgeColors: Record<string, string> = {
  github: "bg-green-400/15 text-green-400 border-green-400/30",
  stackoverflow: "bg-orange-400/15 text-orange-400 border-orange-400/30",
  hackernews: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  devto: "bg-purple-400/15 text-purple-400 border-purple-400/30",
  hashnode: "bg-blue-400/15 text-blue-400 border-blue-400/30",
  gitlab: "bg-pink-400/15 text-pink-400 border-pink-400/30",
  npm: "bg-red-400/15 text-red-400 border-red-400/30",
  pypi: "bg-yellow-500/15 text-yellow-500 border-yellow-500/30",
  crates: "bg-orange-600/15 text-orange-500 border-orange-500/30",
  reddit: "bg-rose-400/15 text-rose-400 border-rose-400/30",
  meetup: "bg-pink-500/15 text-pink-500 border-pink-500/30",
  opencollective: "bg-teal-400/15 text-teal-400 border-teal-400/30",
};

const SOURCE_BADGE_LABELS: Record<string, string> = {
  github: "GH", stackoverflow: "SO", hackernews: "HN", devto: "DEV", hashnode: "HSH",
  gitlab: "GL", npm: "NPM", pypi: "PY", crates: "RS", reddit: "RDT", meetup: "MU", opencollective: "OC",
};

function SourceBadge({ source }: { source: string }) {
  const cls = sourceBadgeColors[source] ?? "bg-secondary text-muted-foreground border-border";
  const label = SOURCE_BADGE_LABELS[source] ?? source.toUpperCase().slice(0, 4);
  return (
    <span className={clsx("text-[10px] font-mono px-1.5 py-0.5 rounded border", cls)}>
      {label}
    </span>
  );
}

const priorityLabel = (p: number) =>
  p >= 0.70 ? { label: "CONTACT NOW", cls: "text-green-400 border-green-400/40 bg-green-400/10" }
  : p >= 0.55 ? { label: "THIS WEEK", cls: "text-blue-400 border-blue-400/40 bg-blue-400/10" }
  : p >= 0.40 ? { label: "WARM UP", cls: "text-yellow-400 border-yellow-400/40 bg-yellow-400/10" }
  : { label: "PARK", cls: "text-muted-foreground border-border/40 bg-muted/10" };

// ─── GitHub Search Section ────────────────────────────────────────────────────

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
      <div className="p-6 border-b border-border/40 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-1 h-full bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.8)]" />
        <div className="flex items-center gap-3 mb-1">
          <Github className="w-5 h-5 text-green-400" />
          <h3 className="text-lg font-display font-semibold text-white">GitHub Radar</h3>
          <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-green-400/10 text-green-400 border border-green-400/30">LIVE</span>
          <SourceBadge source="github" />
        </div>
        <p className="text-sm text-muted-foreground ml-8">Search real GitHub profiles. Score them. Import into your pipeline.</p>
      </div>

      <div className="p-6 space-y-5">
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

        {(roleTemplates ?? []).length > 0 && (
          <div>
            <label className="block text-xs font-mono font-medium text-muted-foreground mb-2 uppercase tracking-wider flex items-center gap-1.5">
              <Briefcase className="w-3 h-3" /> Role Context <span className="text-[10px] text-muted-foreground/60 normal-case">(optional)</span>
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
                    {r.avatarUrl && <img src={r.avatarUrl} alt={r.username} className="w-10 h-10 rounded-full shrink-0 object-cover" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="font-semibold text-white text-sm">{r.fullName ?? r.username}</span>
                        <span className="text-xs text-muted-foreground font-mono">@{r.username}</span>
                        <SourceBadge source="github" />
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

// ─── Multi-Source Search Section ─────────────────────────────────────────────

const MULTI_SOURCE_CONFIGS: Array<{
  key: string;
  label: string;
  description: string;
  color: string;
  params: Array<{ name: string; label: string; placeholder: string; paramKey: string }>;
}> = [
  {
    key: "stackoverflow",
    label: "Stack Overflow",
    description: "Users searchable by tag and location, scored by reputation + accepted answers",
    color: "orange",
    params: [
      { name: "tag", label: "Tag (skill)", placeholder: "typescript", paramKey: "tag" },
      { name: "location", label: "Location", placeholder: "Germany", paramKey: "location" },
    ],
  },
  {
    key: "hackernews",
    label: "HackerNews WWTBH",
    description: "Monthly 'Who Wants to Be Hired' thread — DACH/remote candidates actively seeking",
    color: "amber",
    params: [
      { name: "tag", label: "Skill filter (optional)", placeholder: "typescript", paramKey: "tag" },
    ],
  },
  {
    key: "devto",
    label: "Dev.to",
    description: "Authors by tag — low-follower high-quality writers surfaced as Hidden Operators",
    color: "purple",
    params: [
      { name: "tag", label: "Tag", placeholder: "typescript", paramKey: "tag" },
    ],
  },
  {
    key: "hashnode",
    label: "Hashnode",
    description: "GraphQL author search by topic — Hidden Operators with deep content",
    color: "blue",
    params: [
      { name: "tag", label: "Tag", placeholder: "typescript", paramKey: "tag" },
    ],
  },
  {
    key: "gitlab",
    label: "GitLab",
    description: "Public user profiles by skill keyword and location, scored like GitHub",
    color: "pink",
    params: [
      { name: "keyword", label: "Skill keyword", placeholder: "typescript", paramKey: "keyword" },
      { name: "location", label: "Location", placeholder: "Germany", paramKey: "location" },
    ],
  },
  {
    key: "npm",
    label: "npm Packages",
    description: "Package maintainers — weekly download count as credibility multiplier",
    color: "red",
    params: [
      { name: "keyword", label: "Package keyword", placeholder: "react", paramKey: "keyword" },
    ],
  },
  {
    key: "pypi",
    label: "PyPI",
    description: "Python package maintainers discovered by package name",
    color: "yellow",
    params: [
      { name: "keyword", label: "Package name", placeholder: "requests", paramKey: "keyword" },
    ],
  },
  {
    key: "crates",
    label: "crates.io",
    description: "Rust crate maintainers — weekly downloads as top-tier signal",
    color: "orange",
    params: [
      { name: "keyword", label: "Crate keyword", placeholder: "tokio", paramKey: "keyword" },
    ],
  },
  {
    key: "reddit",
    label: "Reddit r/forhire",
    description: "r/forhire, r/remotejs, r/devops job-seeking posts — DACH/remote filter",
    color: "rose",
    params: [
      { name: "subreddit", label: "Subreddit", placeholder: "forhire", paramKey: "subreddit" },
      { name: "keyword", label: "Skill filter (optional)", placeholder: "typescript", paramKey: "keyword" },
    ],
  },
  {
    key: "meetup",
    label: "Meetup.com",
    description: "DACH tech event attendees and organizers — strong local community signal",
    color: "pink",
    params: [
      { name: "city", label: "City", placeholder: "berlin", paramKey: "city" },
      { name: "topic", label: "Tech topic", placeholder: "typescript", paramKey: "tag" },
    ],
  },
  {
    key: "opencollective",
    label: "Open Collective",
    description: "Funded OSS maintainers — funding amount and backer count as credibility signal",
    color: "teal",
    params: [
      { name: "keyword", label: "Project keyword", placeholder: "javascript", paramKey: "keyword" },
    ],
  },
];

const colorMap: Record<string, { border: string; bg: string; text: string; btn: string }> = {
  orange: { border: "border-orange-400/50", bg: "bg-orange-400/10", text: "text-orange-400", btn: "bg-orange-500 hover:bg-orange-400" },
  amber: { border: "border-amber-500/50", bg: "bg-amber-500/10", text: "text-amber-500", btn: "bg-amber-500 hover:bg-amber-400" },
  purple: { border: "border-purple-400/50", bg: "bg-purple-400/10", text: "text-purple-400", btn: "bg-purple-500 hover:bg-purple-400" },
  blue: { border: "border-blue-400/50", bg: "bg-blue-400/10", text: "text-blue-400", btn: "bg-blue-500 hover:bg-blue-400" },
  pink: { border: "border-pink-400/50", bg: "bg-pink-400/10", text: "text-pink-400", btn: "bg-pink-500 hover:bg-pink-400" },
  red: { border: "border-red-400/50", bg: "bg-red-400/10", text: "text-red-400", btn: "bg-red-500 hover:bg-red-400" },
  yellow: { border: "border-yellow-500/50", bg: "bg-yellow-500/10", text: "text-yellow-500", btn: "bg-yellow-500 hover:bg-yellow-400" },
  rose: { border: "border-rose-400/50", bg: "bg-rose-400/10", text: "text-rose-400", btn: "bg-rose-500 hover:bg-rose-400" },
  teal: { border: "border-teal-400/50", bg: "bg-teal-400/10", text: "text-teal-400", btn: "bg-teal-500 hover:bg-teal-400" },
};

function MultiSourceResultCard({ r, onImport, importing, imported: isImported }: {
  r: MultiSourceResult;
  onImport: (r: MultiSourceResult) => void;
  importing: boolean;
  imported: boolean;
}) {
  const p = priorityLabel(r.outreachPriority);
  const confidenceColor = r.confidenceLevel === "high" ? "text-green-400" : r.confidenceLevel === "medium" ? "text-yellow-400" : "text-muted-foreground";

  return (
    <div className={clsx(
      "flex items-start gap-4 p-4 rounded-xl border transition-all",
      isImported ? "border-green-400/20 bg-green-400/5" : "border-border/40 bg-secondary/20"
    )}>
      {r.avatarUrl ? (
        <img src={r.avatarUrl} alt={r.username} className="w-10 h-10 rounded-full shrink-0 object-cover" />
      ) : (
        <div className="w-10 h-10 rounded-full shrink-0 bg-secondary/60 flex items-center justify-center text-muted-foreground text-sm font-mono">
          {(r.fullName ?? r.username).charAt(0).toUpperCase()}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <span className="font-semibold text-white text-sm">{r.fullName ?? r.username}</span>
          <SourceBadge source={r.importedFrom} />
          <span className={clsx("text-xs font-mono px-1.5 py-0.5 rounded border", stateColors[r.state] ?? stateColors.STABLE)}>{r.state}</span>
          <span className={clsx("text-xs font-mono px-1.5 py-0.5 rounded border", p.cls)}>{p.label}</span>
        </div>
        {r.location && <div className="text-xs text-muted-foreground mb-1">📍 {r.location}</div>}
        {r.bio && <div className="text-xs text-muted-foreground/80 italic mb-2 line-clamp-2">"{r.bio}"</div>}
        <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground flex-wrap mb-1">
          <span>Qual <span className="text-white">{r.qualificationScore}</span></span>
          <span className={confidenceColor}>{r.confidenceLevel.toUpperCase()}</span>
          <span>α <span className="text-white">{(r.alphaScore * 100).toFixed(0)}%</span></span>
          <span>↕ <span className="text-white">{(r.switchProbability * 100).toFixed(0)}%</span></span>
          <span>📬 <span className="text-white">{(r.contactability * 100).toFixed(0)}%</span></span>
          {r.sourceReputation > 0 && (
            <span className="text-muted-foreground/70">
              rep <span className="text-white">{r.sourceReputation >= 1000 ? `${(r.sourceReputation / 1000).toFixed(0)}k` : r.sourceReputation}</span>
            </span>
          )}
        </div>
        {r.stack.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-1">
            {r.stack.slice(0, 5).map(t => (
              <span key={t} className="text-[10px] px-1.5 py-0.5 rounded bg-secondary/60 text-muted-foreground font-mono">{t}</span>
            ))}
          </div>
        )}
        {r.switchReason && (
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
            onClick={() => onImport(r)}
            disabled={importing}
            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-primary/20 hover:bg-primary/30 text-primary border border-primary/30 font-mono transition-all disabled:opacity-50"
          >
            {importing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
            Import
          </button>
        )}
      </div>
    </div>
  );
}

function MultiSourceSection({ sourceKey, onImported }: { sourceKey: string; onImported: () => void }) {
  const config = MULTI_SOURCE_CONFIGS.find(c => c.key === sourceKey);
  const [params, setParams] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<MultiSourceResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState<Set<string>>(new Set());
  const [imported, setImported] = useState<Set<string>>(new Set());

  if (!config) return null;

  const colors = colorMap[config.color] ?? colorMap.orange!;

  const runSearch = async () => {
    setLoading(true);
    setError(null);
    setResults([]);
    try {
      const body: Record<string, string> = { source: sourceKey };
      for (const p of config.params) {
        if (params[p.name]) body[p.paramKey] = params[p.name]!;
      }
      const res = await fetch(`${import.meta.env.BASE_URL}api/multi-source/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      setResults(data.results ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const importCandidate = async (r: MultiSourceResult) => {
    setImporting(prev => new Set(prev).add(r.username));
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/multi-source/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(r),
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

  return (
    <div className="glass-panel rounded-2xl overflow-hidden mb-6">
      <div className="p-5 border-b border-border/40 relative overflow-hidden">
        <div className={clsx("absolute top-0 left-0 w-1 h-full", colors.bg.replace("/10", ""))} style={{ background: `var(--${config.color}-500, #888)` }} />
        <div className="flex items-center gap-3 mb-1">
          <Globe className={clsx("w-4 h-4", colors.text)} />
          <h3 className="text-base font-display font-semibold text-white">{config.label}</h3>
          <span className={clsx("text-xs font-mono px-2 py-0.5 rounded-full border", colors.bg, colors.text, colors.border)}>LIVE</span>
          <SourceBadge source={sourceKey} />
        </div>
        <p className="text-xs text-muted-foreground ml-7">{config.description}</p>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {config.params.map(p => (
            <div key={p.name}>
              <label className="block text-xs font-mono font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">{p.label}</label>
              <input
                value={params[p.name] ?? ""}
                onChange={e => setParams(prev => ({ ...prev, [p.name]: e.target.value }))}
                className="w-full bg-secondary/30 border border-border/60 rounded-xl px-3 py-2 text-white font-mono text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/50"
                placeholder={p.placeholder}
              />
            </div>
          ))}
        </div>

        <button
          onClick={runSearch}
          disabled={loading}
          className={clsx("flex items-center gap-2 px-5 py-2.5 rounded-xl text-black font-bold transition-all disabled:opacity-50", colors.btn)}
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          {loading ? `Searching ${config.label}...` : `Search ${config.label}`}
        </button>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        {results.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="text-xs text-muted-foreground">{results.length} profiles found</span>
            </div>
            <div className="space-y-3">
              {results.map(r => (
                <MultiSourceResultCard
                  key={r.username}
                  r={r}
                  onImport={importCandidate}
                  importing={importing.has(r.username)}
                  imported={r.alreadyImported || imported.has(r.username)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Data Source Settings Panel ───────────────────────────────────────────────

function DataSourceSettings({ onClose }: { onClose: () => void }) {
  const [sources, setSources] = useState<DataSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}api/multi-source/sources`)
      .then(r => r.json())
      .then(setSources)
      .finally(() => setLoading(false));
  }, []);

  const toggle = async (key: string, enabled: boolean) => {
    setSaving(key);
    try {
      await fetch(`${import.meta.env.BASE_URL}api/multi-source/sources/${key}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      setSources(prev => prev.map(s => s.key === key ? { ...s, enabled } : s));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="glass-panel rounded-2xl w-full max-w-lg overflow-hidden">
        <div className="p-5 border-b border-border/40 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-display font-semibold text-white">Data Sources</h2>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-2 max-h-[70vh] overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          ) : (
            sources.map(source => (
              <div key={source.key} className="flex items-center justify-between p-3 rounded-xl border border-border/30 bg-secondary/20">
                <div className="flex items-center gap-3">
                  <SourceBadge source={source.key} />
                  <span className="text-sm text-white">{source.label}</span>
                </div>
                <button
                  onClick={() => toggle(source.key, !source.enabled)}
                  disabled={saving === source.key}
                  className="flex items-center gap-2 text-xs font-mono transition-all disabled:opacity-50"
                >
                  {saving === source.key ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : source.enabled ? (
                    <ToggleRight className="w-6 h-6 text-green-400" />
                  ) : (
                    <ToggleLeft className="w-6 h-6 text-muted-foreground" />
                  )}
                  <span className={source.enabled ? "text-green-400" : "text-muted-foreground"}>
                    {source.enabled ? "ON" : "OFF"}
                  </span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Scout Page ──────────────────────────────────────────────────────────

export default function Scout() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const createMutation = useCreateCandidate();
  const [showManual, setShowManual] = useState(false);
  const [activeTab, setActiveTab] = useState<"github" | "multi">("github");
  const [activeMultiSource, setActiveMultiSource] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [enabledSources, setEnabledSources] = useState<Set<string>>(new Set(MULTI_SOURCE_CONFIGS.map(c => c.key)));

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}api/multi-source/sources`)
      .then(r => r.json())
      .then((sources: DataSource[]) => {
        setEnabledSources(new Set(sources.filter(s => s.enabled).map(s => s.key)));
      })
      .catch(() => {});
  }, [showSettings]);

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

  const visibleMultiSources = MULTI_SOURCE_CONFIGS.filter(c => enabledSources.has(c.key));

  return (
    <Layout>
      <div className="max-w-4xl mx-auto pb-12">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2">Scout</h1>
            <p className="text-muted-foreground">Multi-source talent radar — surface Dark Talent across 12 live data sources.</p>
          </div>
          <button
            onClick={() => setShowSettings(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border/40 bg-secondary/20 text-muted-foreground hover:text-white hover:border-border transition-all text-sm font-mono"
          >
            <Settings className="w-4 h-4" /> Data Sources
          </button>
        </div>

        {showSettings && <DataSourceSettings onClose={() => setShowSettings(false)} />}

        {/* Source tabs */}
        <div className="flex items-center gap-2 mb-6 border-b border-border/40 pb-4 flex-wrap">
          <button
            onClick={() => setActiveTab("github")}
            className={clsx(
              "flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-mono transition-all",
              activeTab === "github"
                ? "border-green-400/50 bg-green-400/10 text-green-400"
                : "border-border/30 bg-secondary/20 text-muted-foreground hover:border-border hover:text-white"
            )}
          >
            <Github className="w-4 h-4" /> GitHub Radar
          </button>
          {MULTI_SOURCE_CONFIGS.filter(c => enabledSources.has(c.key)).map(source => (
            <button
              key={source.key}
              onClick={() => {
                setActiveTab("multi");
                setActiveMultiSource(source.key);
              }}
              className={clsx(
                "flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-mono transition-all",
                activeTab === "multi" && activeMultiSource === source.key
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border/30 bg-secondary/20 text-muted-foreground hover:border-border hover:text-white"
              )}
            >
              <SourceBadge source={source.key} />
              {source.label}
            </button>
          ))}
        </div>

        {/* Active tab content */}
        {activeTab === "github" && (
          <GitHubSearchSection onImported={handleImported} />
        )}

        {activeTab === "multi" && activeMultiSource && enabledSources.has(activeMultiSource) && (
          <MultiSourceSection sourceKey={activeMultiSource} onImported={handleImported} />
        )}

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
