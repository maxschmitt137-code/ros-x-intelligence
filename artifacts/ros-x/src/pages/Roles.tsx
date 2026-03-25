import { Layout } from "@/components/Layout";
import {
  useListRoleTemplates,
  useCreateRoleTemplate,
  useDeleteRoleTemplate,
  useSeedRoleTemplates,
  type RoleTemplate,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Briefcase, Plus, Trash2, Sparkles, ChevronDown, ChevronRight, Settings2, X } from "lucide-react";
import { clsx } from "clsx";

const HOOK_LABELS: Record<string, string> = {
  direct_job_pitch: "Direct Job Pitch",
  soft_curiosity: "Soft Curiosity",
  trajectory: "Trajectory / Career",
  distribution_fix: "Distribution Fix",
};

function TemplateCard({ template, onDelete }: { template: RoleTemplate; onDelete: (id: number) => void }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={clsx(
      "bg-card/60 border rounded-2xl overflow-hidden transition-all",
      template.isBuiltIn ? "border-primary/20" : "border-border/40"
    )}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h3 className="font-semibold text-white text-sm">{template.name}</h3>
              {template.isBuiltIn && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full border bg-primary/10 text-primary border-primary/20">BUILT-IN</span>
              )}
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-border/40 text-muted-foreground">
                min {template.minQualificationScore}/100
              </span>
            </div>

            {/* Must-have stack */}
            <div className="flex flex-wrap gap-1 mb-2">
              {template.mustHaveStack.map((s) => (
                <span key={s} className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success border border-success/20">{s}</span>
              ))}
              {template.niceToHaveStack.slice(0, 4).map((s) => (
                <span key={s} className="text-[10px] px-2 py-0.5 rounded-full bg-secondary/50 text-muted-foreground border border-border/30">{s}</span>
              ))}
              {template.niceToHaveStack.length > 4 && (
                <span className="text-[10px] text-muted-foreground">+{template.niceToHaveStack.length - 4} more</span>
              )}
            </div>

            {/* Outreach rec row */}
            <div className="flex gap-3 text-xs text-muted-foreground">
              {template.hookRecommendation && (
                <span>Hook: <span className="text-primary">{HOOK_LABELS[template.hookRecommendation] ?? template.hookRecommendation}</span></span>
              )}
              {template.channelRecommendation && (
                <span>Channel: <span className="text-warning">{template.channelRecommendation}</span></span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setExpanded(p => !p)}
              className="text-muted-foreground hover:text-white p-1 transition-colors"
            >
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {!template.isBuiltIn && (
              <button
                onClick={() => onDelete(template.id)}
                className="text-muted-foreground hover:text-destructive p-1 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {expanded && (
          <div className="mt-3 pt-3 border-t border-border/30 space-y-2 text-xs">
            {template.preferredLocations.length > 0 && (
              <div>
                <span className="text-muted-foreground">Locations: </span>
                <span className="text-white">{template.preferredLocations.join(", ")}</span>
              </div>
            )}
            {template.rejectTerms.length > 0 && (
              <div>
                <span className="text-muted-foreground">Reject terms: </span>
                <span className="text-destructive">{template.rejectTerms.join(", ")}</span>
              </div>
            )}
            {template.notes && (
              <p className="text-muted-foreground italic">{template.notes}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CreateTemplateForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const createMutation = useCreateRoleTemplate();
  const [name, setName] = useState("");
  const [mustHaveStack, setMustHaveStack] = useState("");
  const [niceToHaveStack, setNiceToHaveStack] = useState("");
  const [rejectTerms, setRejectTerms] = useState("");
  const [minQualificationScore, setMinQualificationScore] = useState(55);
  const [preferredLocations, setPreferredLocations] = useState("");
  const [hookRecommendation, setHookRecommendation] = useState("soft_curiosity");
  const [channelRecommendation, setChannelRecommendation] = useState("GitHub DM");
  const [notes, setNotes] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    createMutation.mutate(
      {
        data: {
          name: name.trim(),
          mustHaveStack: mustHaveStack.split(",").map(s => s.trim()).filter(Boolean),
          niceToHaveStack: niceToHaveStack.split(",").map(s => s.trim()).filter(Boolean),
          rejectTerms: rejectTerms.split(",").map(s => s.trim()).filter(Boolean),
          minQualificationScore,
          preferredLocations: preferredLocations.split(",").map(s => s.trim()).filter(Boolean),
          hookRecommendation: hookRecommendation || null,
          channelRecommendation: channelRecommendation || null,
          notes: notes.trim() || null,
        }
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["/api/role-templates"] });
          onClose();
        }
      }
    );
  };

  const inputClass = "w-full bg-secondary/30 border border-border/60 rounded-xl px-3 py-2 text-white text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/50";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-card border border-border/50 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border/50 sticky top-0 bg-card">
          <h3 className="text-lg font-display font-semibold text-white">New Role Template</h3>
          <button onClick={onClose} className="p-1 text-muted-foreground hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Role Name *</label>
            <input value={name} onChange={e => setName(e.target.value)} className={inputClass} placeholder="Senior Fullstack PHP/TS DACH" required />
          </div>
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Must-have Stack (comma-separated)</label>
            <input value={mustHaveStack} onChange={e => setMustHaveStack(e.target.value)} className={inputClass} placeholder="PHP, TypeScript" />
          </div>
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Nice-to-have Stack (comma-separated)</label>
            <input value={niceToHaveStack} onChange={e => setNiceToHaveStack(e.target.value)} className={inputClass} placeholder="React, Node.js, Docker" />
          </div>
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Reject Terms (comma-separated)</label>
            <input value={rejectTerms} onChange={e => setRejectTerms(e.target.value)} className={inputClass} placeholder="student, bootcamp, junior" />
          </div>
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Min Qualification Score ({minQualificationScore}/100)</label>
            <input type="range" min="30" max="90" step="5" value={minQualificationScore} onChange={e => setMinQualificationScore(Number(e.target.value))} className="w-full" />
          </div>
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Preferred Locations (comma-separated)</label>
            <input value={preferredLocations} onChange={e => setPreferredLocations(e.target.value)} className={inputClass} placeholder="Germany, Poland, Remote EU" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Hook Type</label>
              <select value={hookRecommendation} onChange={e => setHookRecommendation(e.target.value)} className={clsx(inputClass, "appearance-none")}>
                <option value="soft_curiosity" className="bg-card">Soft Curiosity</option>
                <option value="direct_job_pitch" className="bg-card">Direct Job Pitch</option>
                <option value="trajectory" className="bg-card">Trajectory</option>
                <option value="distribution_fix" className="bg-card">Distribution Fix</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Channel</label>
              <select value={channelRecommendation} onChange={e => setChannelRecommendation(e.target.value)} className={clsx(inputClass, "appearance-none")}>
                <option value="GitHub DM" className="bg-card">GitHub DM</option>
                <option value="Email" className="bg-card">Email</option>
                <option value="LinkedIn" className="bg-card">LinkedIn</option>
                <option value="Twitter/X" className="bg-card">Twitter/X</option>
                <option value="Dribbble" className="bg-card">Dribbble</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-mono text-muted-foreground mb-1 uppercase">Notes</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} className={clsx(inputClass, "h-20 resize-none")} placeholder="Context for this role..." />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2 rounded-xl border border-border/50 text-muted-foreground hover:text-white text-sm transition-colors">Cancel</button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="flex-1 py-2 rounded-xl bg-primary/20 border border-primary/40 text-primary text-sm font-semibold hover:bg-primary/30 disabled:opacity-50 transition-colors"
            >
              {createMutation.isPending ? "Creating..." : "Create Template"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Roles() {
  const queryClient = useQueryClient();
  const { data: templates, isLoading } = useListRoleTemplates();
  const deleteMutation = useDeleteRoleTemplate();
  const seedMutation = useSeedRoleTemplates();
  const [showCreate, setShowCreate] = useState(false);

  const handleDelete = (id: number) => {
    if (!confirm("Delete this role template?")) return;
    deleteMutation.mutate({ id }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/role-templates"] }),
    });
  };

  const handleSeed = () => {
    seedMutation.mutate(undefined as unknown as void, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/role-templates"] }),
    });
  };

  const builtIn = (templates ?? []).filter(t => t.isBuiltIn);
  const custom = (templates ?? []).filter(t => !t.isBuiltIn);

  return (
    <Layout>
      <div className="max-w-4xl mx-auto pb-12">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2">Role Templates</h1>
            <p className="text-muted-foreground">Define target roles to focus your search and scoring on what "good" means.</p>
          </div>
          <div className="flex gap-2 shrink-0">
            {builtIn.length === 0 && (
              <button
                onClick={handleSeed}
                disabled={seedMutation.isPending}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-primary/30 bg-primary/10 text-primary text-sm hover:bg-primary/20 disabled:opacity-50 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                {seedMutation.isPending ? "Seeding..." : "Load 5 Built-in Templates"}
              </button>
            )}
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary/20 border border-primary/40 text-primary text-sm font-semibold hover:bg-primary/30 transition-colors"
            >
              <Plus className="w-4 h-4" /> New Template
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Settings2 className="w-8 h-8 text-primary animate-pulse" />
          </div>
        ) : (
          <>
            {builtIn.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center gap-2 mb-3">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <h2 className="text-sm font-mono font-semibold text-white uppercase tracking-wider">Built-in Templates</h2>
                  <span className="text-xs text-muted-foreground">{builtIn.length} roles</span>
                </div>
                <div className="space-y-3">
                  {builtIn.map(t => (
                    <TemplateCard key={t.id} template={t} onDelete={handleDelete} />
                  ))}
                </div>
              </div>
            )}

            {custom.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center gap-2 mb-3">
                  <Briefcase className="w-4 h-4 text-warning" />
                  <h2 className="text-sm font-mono font-semibold text-white uppercase tracking-wider">Custom Templates</h2>
                  <span className="text-xs text-muted-foreground">{custom.length} roles</span>
                </div>
                <div className="space-y-3">
                  {custom.map(t => (
                    <TemplateCard key={t.id} template={t} onDelete={handleDelete} />
                  ))}
                </div>
              </div>
            )}

            {(templates ?? []).length === 0 && (
              <div className="text-center py-16 text-muted-foreground">
                <Briefcase className="w-12 h-12 mx-auto mb-4 opacity-30" />
                <p className="text-lg font-medium mb-2">No role templates yet</p>
                <p className="text-sm mb-6">Load the 5 built-in templates or create your own to focus your recruiting engine.</p>
                <button onClick={handleSeed} className="px-6 py-3 rounded-xl bg-primary/20 border border-primary/40 text-primary hover:bg-primary/30 transition-colors">
                  Load Built-in Templates
                </button>
              </div>
            )}
          </>
        )}

        {showCreate && <CreateTemplateForm onClose={() => setShowCreate(false)} />}
      </div>
    </Layout>
  );
}
