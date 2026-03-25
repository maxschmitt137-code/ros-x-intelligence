import { useState, useRef } from "react";
import { Layout } from "@/components/Layout";
import { Brain, Upload, BookOpen, Zap, Loader2, CheckCircle, AlertCircle, Clock, FileText } from "lucide-react";
import { clsx } from "clsx";
import { formatDistanceToNow } from "date-fns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface KnowledgeEntry {
  id: number;
  source: string;
  category: "hook_pattern" | "candidate_behavior" | "market_signal" | "channel_insight" | "objection_pattern" | "auto_learned";
  summary: string;
  insights: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

const CATEGORY_META: Record<string, { label: string; color: string; bg: string }> = {
  hook_pattern: { label: "Hook Pattern", color: "text-[var(--ros-bl2)]", bg: "rgba(61,92,255,.15)" },
  candidate_behavior: { label: "Candidate Behavior", color: "text-[var(--ros-cy)]", bg: "rgba(0,212,255,.12)" },
  market_signal: { label: "Market Signal", color: "text-[var(--ros-ye)]", bg: "rgba(232,192,48,.15)" },
  channel_insight: { label: "Channel Insight", color: "text-[var(--ros-gn)]", bg: "rgba(0,224,143,.12)" },
  objection_pattern: { label: "Objection Pattern", color: "text-destructive", bg: "rgba(239,68,68,.12)" },
  auto_learned: { label: "Auto-Learned", color: "text-purple-400", bg: "rgba(168,85,247,.12)" },
};

function CategoryBadge({ category }: { category: string }) {
  const meta = CATEGORY_META[category] ?? { label: category, color: "text-muted-foreground", bg: "rgba(255,255,255,.08)" };
  return (
    <span
      className={clsx("inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase tracking-wide", meta.color)}
      style={{ backgroundColor: meta.bg }}
    >
      {meta.label}
    </span>
  );
}

function SourceTag({ source }: { source: string }) {
  const isAuto = source.startsWith("auto_learned:");
  const label = isAuto ? "Auto-Learned" : source;
  return (
    <span className="text-[10px] font-mono text-muted-foreground truncate max-w-[200px]" title={source}>
      {label}
    </span>
  );
}

export default function Knowledge() {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [activeTab, setActiveTab] = useState<"text" | "pdf">("text");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: entries = [], isLoading } = useQuery<KnowledgeEntry[]>({
    queryKey: ["knowledge"],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}api/knowledge`);
      if (!res.ok) throw new Error("Failed to fetch knowledge entries");
      return res.json() as Promise<KnowledgeEntry[]>;
    },
  });

  const ingestMutation = useMutation({
    mutationFn: async ({ content, source: src, file }: { content?: string; source: string; file?: File }) => {
      let res: Response;
      if (file) {
        const formData = new FormData();
        formData.append("pdf", file);
        formData.append("source", src || file.name);
        res = await fetch(`${import.meta.env.BASE_URL}api/knowledge`, {
          method: "POST",
          body: formData,
        });
      } else {
        res = await fetch(`${import.meta.env.BASE_URL}api/knowledge`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content, source: src || "manual_upload" }),
        });
      }
      if (!res.ok) {
        const err = await res.json() as { error?: string };
        throw new Error(err.error ?? "Ingestion failed");
      }
      return res.json();
    },
    onSuccess: () => {
      setUploadStatus("success");
      setText("");
      setSource("");
      setPdfFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      queryClient.invalidateQueries({ queryKey: ["knowledge"] });
      setTimeout(() => setUploadStatus("idle"), 3000);
    },
    onError: (err: Error) => {
      setUploadStatus("error");
      setErrorMsg(err.message);
    },
  });

  const handleSubmit = () => {
    if (activeTab === "pdf") {
      if (!pdfFile) return;
      setUploadStatus("loading");
      setErrorMsg("");
      ingestMutation.mutate({ source, file: pdfFile });
    } else {
      if (!text.trim()) return;
      setUploadStatus("loading");
      setErrorMsg("");
      ingestMutation.mutate({ content: text, source });
    }
  };

  const autoLearned = entries.filter((e) => e.category === "auto_learned");
  const manual = entries.filter((e) => e.category !== "auto_learned");

  return (
    <Layout>
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ background: "linear-gradient(135deg, rgba(61,92,255,.3), rgba(168,85,247,.3))", border: "1px solid rgba(168,85,247,.3)" }}>
                <Brain className="w-5 h-5 text-purple-400" />
              </div>
              <h1 className="font-display text-2xl font-bold text-white">Knowledge Base</h1>
            </div>
            <p className="text-sm text-muted-foreground ml-12">
              Feed the system — it learns from every document and outcome.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="font-display text-2xl font-bold text-white">{entries.length}</div>
              <div className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">entries</div>
            </div>
            <div className="text-right">
              <div className="font-display text-2xl font-bold text-purple-400">{autoLearned.length}</div>
              <div className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">auto-learned</div>
            </div>
          </div>
        </div>

        {/* Status bar */}
        {entries.length > 0 && (
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm"
            style={{ backgroundColor: "rgba(168,85,247,.08)", border: "1px solid rgba(168,85,247,.2)" }}>
            <Zap className="w-4 h-4 text-purple-400 shrink-0" />
            <span className="text-purple-300 font-medium">{entries.length} knowledge entries</span>
            <span className="text-muted-foreground">are influencing outreach generation and scoring</span>
            {autoLearned.length > 0 && (
              <span className="ml-auto text-[10px] font-mono text-muted-foreground">
                {autoLearned.length} auto-learned from outcomes
              </span>
            )}
          </div>
        )}

        {/* Upload Form */}
        <div className="glass-panel rounded-2xl p-6 border border-border/30">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-white">Add Knowledge</h2>
            </div>
            <div className="flex gap-1 p-0.5 rounded-lg" style={{ backgroundColor: "rgba(255,255,255,.05)" }}>
              {(["text", "pdf"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => { setActiveTab(tab); setUploadStatus("idle"); }}
                  className={clsx(
                    "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all",
                    activeTab === tab ? "text-white" : "text-muted-foreground hover:text-white"
                  )}
                  style={activeTab === tab ? { backgroundColor: "rgba(61,92,255,.3)" } : {}}
                >
                  {tab === "pdf" ? <FileText className="w-3 h-3" /> : <Upload className="w-3 h-3" />}
                  {tab === "text" ? "Paste Text" : "Upload PDF"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5 block">
                Source label (optional)
              </label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="e.g. linkedin_outreach_guide, recruiter_playbook_2024"
                className="w-full px-3 py-2 rounded-lg text-sm bg-transparent border text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1"
                style={{ borderColor: "rgba(61,92,255,.25)" }}
              />
            </div>

            {activeTab === "text" ? (
              <div>
                <label className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5 block">
                  Content (paste text, notes, or any recruiting insight)
                </label>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={6}
                  placeholder="Paste any text: recruiting guides, outcome notes, market research, hook patterns that worked, objections you've encountered..."
                  className="w-full px-3 py-2 rounded-lg text-sm bg-transparent border text-white placeholder:text-muted-foreground focus:outline-none focus:ring-1 resize-y"
                  style={{ borderColor: "rgba(61,92,255,.25)" }}
                />
                <div className="flex items-center justify-between mt-1">
                  <span className="text-[10px] font-mono text-muted-foreground">{text.length} chars</span>
                  <span className="text-[10px] font-mono text-muted-foreground">OpenAI extracts structured insights automatically</span>
                </div>
              </div>
            ) : (
              <div>
                <label className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5 block">
                  PDF File (max 10MB)
                </label>
                <div
                  className="flex flex-col items-center justify-center gap-3 py-8 rounded-lg border-2 border-dashed cursor-pointer transition-all hover:opacity-80"
                  style={{ borderColor: "rgba(61,92,255,.3)", backgroundColor: "rgba(61,92,255,.04)" }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileText className="w-8 h-8 text-muted-foreground" />
                  {pdfFile ? (
                    <div className="text-center">
                      <div className="text-sm text-white font-medium">{pdfFile.name}</div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">{(pdfFile.size / 1024).toFixed(1)} KB</div>
                    </div>
                  ) : (
                    <div className="text-center">
                      <div className="text-sm text-muted-foreground">Click to select a PDF</div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">Text will be extracted and analyzed</div>
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setPdfFile(f);
                    setUploadStatus("idle");
                  }}
                />
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                onClick={handleSubmit}
                disabled={(activeTab === "text" ? !text.trim() : !pdfFile) || uploadStatus === "loading"}
                className={clsx(
                  "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all",
                  ((activeTab === "text" ? !text.trim() : !pdfFile) || uploadStatus === "loading")
                    ? "opacity-40 cursor-not-allowed"
                    : "hover:opacity-90"
                )}
                style={{ backgroundColor: "var(--ros-bl)", color: "white" }}
              >
                {uploadStatus === "loading" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Brain className="w-4 h-4" />
                )}
                {uploadStatus === "loading" ? "Extracting insights..." : "Extract & Save"}
              </button>

              {uploadStatus === "success" && (
                <div className="flex items-center gap-1.5 text-sm text-green-400">
                  <CheckCircle className="w-4 h-4" />
                  Saved
                </div>
              )}
              {uploadStatus === "error" && (
                <div className="flex items-center gap-1.5 text-sm text-destructive">
                  <AlertCircle className="w-4 h-4" />
                  {errorMsg}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Entries list */}
        <div>
          <div className="flex items-center gap-2 mb-4">
            <BookOpen className="w-4 h-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-white">Knowledge Entries</h2>
            {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
          </div>

          {entries.length === 0 && !isLoading && (
            <div className="text-center py-16 glass-panel rounded-2xl border border-border/30">
              <Brain className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-40" />
              <div className="text-muted-foreground text-sm">No knowledge entries yet.</div>
              <div className="text-muted-foreground text-xs mt-1">
                Add text above or log outcomes — the system learns automatically.
              </div>
            </div>
          )}

          <div className="space-y-3">
            {entries.map((entry) => {
              const insights = entry.insights as Record<string, unknown>;
              const keyFindings = (insights?.keyFindings as string[] | undefined) ?? [];
              return (
                <div
                  key={entry.id}
                  className="glass-panel rounded-xl p-4 border border-border/30 hover:border-border/50 transition-all"
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <CategoryBadge category={entry.category} />
                      <SourceTag source={entry.source} />
                    </div>
                    <div className="flex items-center gap-1 text-muted-foreground shrink-0">
                      <Clock className="w-3 h-3" />
                      <span className="text-[10px] font-mono">
                        {formatDistanceToNow(new Date(entry.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm text-white/90 leading-snug mb-2">{entry.summary}</p>

                  {keyFindings.length > 0 && (
                    <ul className="space-y-1">
                      {keyFindings.slice(0, 3).map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-[var(--ros-bl2)] mt-0.5 shrink-0">›</span>
                          <span className="text-xs text-muted-foreground leading-snug">{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Layout>
  );
}
