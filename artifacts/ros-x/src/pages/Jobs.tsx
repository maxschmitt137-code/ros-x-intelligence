import { useState } from "react";
import { Layout } from "@/components/Layout";
import { MatchResults } from "@/components/MatchResults";
import { Briefcase, Plus, X, ChevronRight, Loader2, AlertCircle, CheckCircle2, Zap } from "lucide-react";
import { clsx } from "clsx";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export interface Job {
  id: number;
  title: string;
  company: string;
  location: string | null;
  remoteType: "remote" | "hybrid" | "onsite";
  rawDescription: string;
  stackCore: string[];
  seniority: "junior" | "mid" | "senior" | "staff" | "principal";
  urgencyScore: number;
  realismScore: number;
  roleHealthFlags?: string[];
  roleHealthScore?: number;
  createdAt: string;
  updatedAt: string;
}

export interface MatchResult {
  matchId: number;
  candidateId: number;
  candidateName: string;
  candidateType: string | null;
  state: string | null;
  location: string | null;
  stack: string[];
  stackFit: number;
  timingFit: number;
  seniorityFit: number;
  locationFit: number;
  reachability: number;
  closeProbability: number;
  placementValue: number;
  finalMatchScore: number;
  whyMatch: string[];
  whyNot: string[];
  recommendedAction: "CONTACT NOW" | "WARM UP" | "PARK" | "NOT WORTH";
  outreachHook: string | null;
  estimatedFee: number;
  expectedValue: number;
}

async function fetchJobs(): Promise<Job[]> {
  const res = await fetch("/api/jobs");
  if (!res.ok) throw new Error("Failed to load jobs");
  return res.json();
}

async function createJob(data: {
  title: string;
  company: string;
  location?: string;
  remoteType: string;
  rawDescription: string;
}): Promise<Job> {
  const res = await fetch("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Failed to create job" }));
    throw new Error(err.error || "Failed to create job");
  }
  return res.json();
}

async function runMatch(jobId: number): Promise<MatchResult[]> {
  const res = await fetch(`/api/jobs/${jobId}/match`, { method: "POST" });
  if (!res.ok) throw new Error("Match engine failed");
  return res.json();
}

async function fetchMatches(jobId: number): Promise<MatchResult[]> {
  const res = await fetch(`/api/jobs/${jobId}/matches`);
  if (!res.ok) throw new Error("Failed to load matches");
  return res.json();
}

function remoteTypeBadge(type: string) {
  const styles: Record<string, string> = {
    remote: "bg-success/20 text-success border-success/30",
    hybrid: "bg-warning/20 text-warning border-warning/30",
    onsite: "bg-destructive/20 text-destructive border-destructive/30",
  };
  return (
    <span className={clsx("px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase font-bold", styles[type] ?? "bg-secondary text-muted-foreground")}>
      {type}
    </span>
  );
}

function urgencyBar(score: number, label: string) {
  const pct = Math.round(score * 100);
  const color = pct >= 70 ? "bg-destructive" : pct >= 40 ? "bg-warning" : "bg-muted-foreground";
  return (
    <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
      <span>{label}</span>
      <div className="flex-1 h-1.5 rounded-full bg-secondary min-w-[40px]">
        <div className={clsx("h-1.5 rounded-full", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-white">{pct}%</span>
    </div>
  );
}

function AddJobForm({ onCancel, onCreate }: { onCancel: () => void; onCreate: (job: Job) => void }) {
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [location, setLocation] = useState("");
  const [remoteType, setRemoteType] = useState<"remote" | "hybrid" | "onsite">("remote");
  const [rawDescription, setRawDescription] = useState("");

  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: createJob,
    onSuccess: (job) => {
      qc.invalidateQueries({ queryKey: ["jobs"] });
      onCreate(job);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !company.trim() || !rawDescription.trim()) return;
    mut.mutate({ title, company, location: location || undefined, remoteType, rawDescription });
  };

  const inputClass =
    "w-full px-4 py-2.5 bg-card/50 border border-border/50 rounded-xl text-sm text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-all";

  return (
    <form onSubmit={handleSubmit} className="glass-panel p-6 rounded-2xl border border-primary/20 space-y-5 animate-slide-up">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
          <Plus className="w-5 h-5 text-primary" /> Add Job
        </h3>
        <button type="button" onClick={onCancel} className="p-1.5 rounded-lg hover:bg-secondary/50 text-muted-foreground hover:text-white transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1.5 block">Job Title *</label>
          <input
            className={inputClass}
            placeholder="e.g. Senior Backend Engineer"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1.5 block">Company *</label>
          <input
            className={inputClass}
            placeholder="e.g. Acme GmbH"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1.5 block">Location</label>
          <input
            className={inputClass}
            placeholder="e.g. Berlin / EU Remote"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
        <div>
          <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1.5 block">Remote Type</label>
          <select
            className={inputClass}
            value={remoteType}
            onChange={(e) => setRemoteType(e.target.value as "remote" | "hybrid" | "onsite")}
          >
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">Onsite</option>
          </select>
        </div>
      </div>

      <div>
        <label className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-1.5 block">
          Raw Job Description * — paste the full JD text for auto-parsing
        </label>
        <textarea
          className={clsx(inputClass, "resize-none min-h-[160px] font-mono text-xs")}
          placeholder="Paste the full job description here. The system will auto-detect stack, seniority, urgency, and realism score from the text..."
          value={rawDescription}
          onChange={(e) => setRawDescription(e.target.value)}
          required
        />
      </div>

      {mut.error && (
        <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {(mut.error as Error).message}
        </div>
      )}

      <div className="flex gap-3 pt-1">
        <button
          type="submit"
          disabled={mut.isPending}
          className="flex items-center gap-2 px-6 py-2.5 bg-primary text-black font-semibold rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {mut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          {mut.isPending ? "Parsing & Saving..." : "Save Job"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-5 py-2.5 rounded-xl border border-border/50 text-muted-foreground hover:text-white hover:border-border transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function RoleHealthChips({ flags }: { flags: string[] }) {
  if (!flags || flags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 mb-3">
      {flags.map((flag, i) => (
        <span
          key={i}
          className="text-[9px] font-bold uppercase px-2 py-0.5 rounded border flex items-center gap-1"
          style={{
            background: "rgba(232,64,64,.08)",
            borderColor: "rgba(232,64,64,.25)",
            color: "#e87878",
          }}
        >
          <AlertCircle className="w-2.5 h-2.5" /> {flag}
        </span>
      ))}
    </div>
  );
}

function JobCard({ job, onFindMatches }: { job: Job; onFindMatches: (job: Job) => void }) {
  const roleHealth = job.roleHealthScore ?? Math.round(((job.urgencyScore + job.realismScore) / 2) * 100);
  const healthColor = roleHealth >= 70 ? "text-success" : roleHealth >= 50 ? "text-warning" : "text-destructive";

  return (
    <div className="glass-panel p-5 rounded-2xl hover:border-primary/20 border border-border/30 transition-all group">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-display font-semibold text-white text-base">{job.title}</h3>
            {remoteTypeBadge(job.remoteType)}
            <span className="text-[10px] font-mono text-muted-foreground uppercase border border-border/40 rounded px-1.5 py-0.5">
              {job.seniority}
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground mt-0.5">
            <Briefcase className="w-3.5 h-3.5" />
            <span>{job.company}</span>
            {job.location && <><span>·</span><span>{job.location}</span></>}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className={clsx("text-2xl font-display font-bold", healthColor)}>{roleHealth}</div>
          <div className="text-[10px] font-mono text-muted-foreground">role health</div>
        </div>
      </div>

      <RoleHealthChips flags={job.roleHealthFlags ?? []} />

      <div className="space-y-1.5 mb-4">
        {urgencyBar(job.urgencyScore, "urgency")}
        {urgencyBar(job.realismScore, "realism")}
      </div>

      {job.stackCore.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {job.stackCore.slice(0, 8).map((tech) => (
            <span key={tech} className="text-[10px] font-mono px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
              {tech}
            </span>
          ))}
          {job.stackCore.length > 8 && (
            <span className="text-[10px] font-mono text-muted-foreground">+{job.stackCore.length - 8} more</span>
          )}
        </div>
      )}

      <button
        onClick={() => onFindMatches(job)}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-primary/10 border border-primary/20 text-primary text-sm font-semibold hover:bg-primary/20 transition-colors group-hover:border-primary/40"
      >
        <Zap className="w-4 h-4" />
        Find Matches
        <ChevronRight className="w-4 h-4 ml-auto" />
      </button>
    </div>
  );
}

export default function Jobs() {
  const [showAddForm, setShowAddForm] = useState(false);
  const [matchJob, setMatchJob] = useState<Job | null>(null);
  const [matchResults, setMatchResults] = useState<MatchResult[] | null>(null);
  const [isMatching, setIsMatching] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);

  const { data: jobs, isLoading } = useQuery<Job[]>({
    queryKey: ["jobs"],
    queryFn: fetchJobs,
  });

  const handleFindMatches = async (job: Job) => {
    setMatchJob(job);
    setMatchResults(null);
    setMatchError(null);
    setIsMatching(true);
    try {
      const results = await runMatch(job.id);
      setMatchResults(results);
    } catch (err) {
      setMatchError((err as Error).message);
    } finally {
      setIsMatching(false);
    }
  };

  if (matchJob && (matchResults !== null || isMatching || matchError)) {
    return (
      <Layout>
        <MatchResults
          job={matchJob}
          results={matchResults ?? []}
          isLoading={isMatching}
          error={matchError}
          onBack={() => {
            setMatchJob(null);
            setMatchResults(null);
            setMatchError(null);
          }}
        />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto pb-12 space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2">Jobs</h1>
            <p className="text-muted-foreground">Paste a job description to auto-parse it, then find the best-matching candidates.</p>
          </div>
          {!showAddForm && (
            <button
              onClick={() => setShowAddForm(true)}
              className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black font-semibold rounded-xl hover:bg-primary/90 transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" /> Add Job
            </button>
          )}
        </div>

        {showAddForm && (
          <AddJobForm
            onCancel={() => setShowAddForm(false)}
            onCreate={() => setShowAddForm(false)}
          />
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2].map((i) => (
              <div key={i} className="h-48 rounded-2xl bg-card/40 border border-border/20 animate-pulse" />
            ))}
          </div>
        ) : !jobs || jobs.length === 0 ? (
          <div className="p-16 text-center bg-card/30 border border-border/30 border-dashed rounded-2xl">
            <Briefcase className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-40" />
            <h3 className="text-lg font-medium text-white mb-1">No jobs yet</h3>
            <p className="text-muted-foreground text-sm">Click "Add Job" and paste a job description to get started.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} onFindMatches={handleFindMatches} />
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
