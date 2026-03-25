import { useGetConnectedTalent } from "@workspace/api-client-react";
import { Users, Link2, Code2 } from "lucide-react";
import { clsx } from "clsx";

const RELATIONSHIP_COLOR: Record<string, string> = {
  "mutual contributor": "text-primary",
  "same ecosystem": "text-warning",
  "shared tech": "text-slate-400",
};

interface Props {
  candidateId: number;
  clusterCount?: number;
}

export function ConnectedTalent({ candidateId, clusterCount }: Props) {
  const { data, isLoading } = useGetConnectedTalent(candidateId);

  if (isLoading) {
    return (
      <div className="mt-4 pt-4 border-t border-border/20">
        <div className="h-16 rounded-xl bg-card/30 animate-pulse" />
      </div>
    );
  }

  const connected = data?.connectedCandidates ?? [];
  const clusters = data?.clusters ?? [];

  if (connected.length === 0 && clusters.length === 0) return null;

  return (
    <div className="mt-4 pt-4 border-t border-border/20">
      <div className="flex items-center gap-2 mb-3">
        <Users className="w-4 h-4 text-primary" />
        <span className="text-xs font-mono text-muted-foreground uppercase tracking-wider">Connected Talent</span>
        {clusters.length > 0 && (
          <span className="text-xs text-muted-foreground">
            · {clusters.length} cluster{clusters.length > 1 ? "s" : ""}, {clusterCount ?? connected.length + 1} members
          </span>
        )}
      </div>

      {connected.length > 0 && (
        <div className="flex flex-col gap-2">
          {connected.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-3 p-2.5 rounded-xl bg-card/40 border border-border/30"
            >
              <div className="w-8 h-8 rounded-lg bg-secondary/50 border border-border/30 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                {(c.fullName ?? c.username).charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white truncate">
                  {c.fullName ?? c.username}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {c.role && <span className="truncate">{c.role}</span>}
                  <span className={clsx("flex items-center gap-1 font-mono", RELATIONSHIP_COLOR[c.relationship] ?? "text-slate-400")}>
                    <Link2 className="w-2.5 h-2.5" />
                    {c.relationship}
                  </span>
                </div>
              </div>
              {c.stack?.slice(0, 2).map(tech => (
                <span key={tech} className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-secondary border border-border/40 text-muted-foreground">
                  <Code2 className="w-2 h-2" />
                  {tech}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}

      {clusters.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {clusters.map((cl) => (
            <span
              key={cl.id}
              title={`${cl.memberCount} members share: ${cl.sharedTech.join(", ")}`}
              className="px-2 py-0.5 rounded text-[10px] font-mono bg-primary/5 border border-primary/20 text-primary/70"
            >
              {cl.label} ×{cl.memberCount}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
