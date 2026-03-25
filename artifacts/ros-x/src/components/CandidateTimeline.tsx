import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { clsx } from "clsx";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ArrowUpCircle,
  PauseCircle,
  XCircle,
  Download,
  BarChart2,
  Activity,
  FileText,
} from "lucide-react";
import { useGetCandidateTimeline } from "@workspace/api-client-react";
import type { CandidateEvent, CandidateEventEventType } from "@workspace/api-client-react";

const EVENT_CONFIG: Record<CandidateEventEventType, {
  icon: React.ReactNode;
  label: string;
  color: string;
}> = {
  imported: {
    icon: <Download className="w-3.5 h-3.5" />,
    label: "Imported",
    color: "text-primary bg-primary/10 border-primary/20",
  },
  promoted: {
    icon: <ArrowUpCircle className="w-3.5 h-3.5" />,
    label: "Promoted",
    color: "text-success bg-success/10 border-success/20",
  },
  parked: {
    icon: <PauseCircle className="w-3.5 h-3.5" />,
    label: "Parked",
    color: "text-warning bg-warning/10 border-warning/20",
  },
  rejected: {
    icon: <XCircle className="w-3.5 h-3.5" />,
    label: "Rejected",
    color: "text-destructive bg-destructive/10 border-destructive/20",
  },
  state_changed: {
    icon: <Activity className="w-3.5 h-3.5" />,
    label: "State Changed",
    color: "text-blue-400 bg-blue-400/10 border-blue-400/20",
  },
  outcome_logged: {
    icon: <BarChart2 className="w-3.5 h-3.5" />,
    label: "Outcome Logged",
    color: "text-purple-400 bg-purple-400/10 border-purple-400/20",
  },
  contacted: {
    icon: <Clock className="w-3.5 h-3.5" />,
    label: "Contacted",
    color: "text-cyan-400 bg-cyan-400/10 border-cyan-400/20",
  },
  note_updated: {
    icon: <FileText className="w-3.5 h-3.5" />,
    label: "Note Updated",
    color: "text-slate-400 bg-slate-400/10 border-slate-400/20",
  },
};

function reasonLabel(reason: string): string {
  return reason.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function EventRow({ event }: { event: CandidateEvent }) {
  const config = EVENT_CONFIG[event.eventType] ?? EVENT_CONFIG.note_updated;
  const meta = event.metadata as Record<string, string> | null;

  let detail = "";
  if (event.toStatus && event.fromStatus && event.fromStatus !== event.toStatus) {
    detail = `${event.fromStatus} → ${event.toStatus}`;
  } else if (event.toStatus) {
    detail = event.toStatus;
  } else if (meta?.outcomeType) {
    detail = meta.outcomeType;
  }

  return (
    <div className="flex items-start gap-3 text-xs">
      <div className={clsx("mt-0.5 p-1.5 rounded-full border shrink-0", config.color)}>
        {config.icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="font-semibold text-white">{config.label}</span>
          {detail && (
            <span className="text-muted-foreground font-mono text-[10px]">{detail}</span>
          )}
          {event.reason && (
            <span className="px-1.5 py-0.5 rounded bg-secondary border border-border/50 text-muted-foreground font-medium text-[10px]">
              {reasonLabel(event.reason)}
            </span>
          )}
        </div>
        <div className="text-muted-foreground/60 mt-0.5">
          {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
        </div>
      </div>
    </div>
  );
}

type Props = {
  candidateId: number;
};

export function CandidateTimeline({ candidateId }: Props) {
  const [open, setOpen] = useState(false);
  const { data: events, isLoading } = useGetCandidateTimeline(candidateId, {
    query: { enabled: open, queryKey: [`/api/candidates/${candidateId}/timeline`] },
  });

  return (
    <div className="mt-4 border-t border-border/30 pt-3">
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 text-xs text-muted-foreground hover:text-white transition-colors w-full"
      >
        <Clock className="w-3.5 h-3.5" />
        <span className="font-medium">Timeline</span>
        {events && events.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border/50 font-mono text-[10px]">
            {events.length}
          </span>
        )}
        <span className="ml-auto">
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2].map(i => (
                <div key={i} className="h-8 rounded-lg bg-secondary/30 animate-pulse" />
              ))}
            </div>
          ) : !events || events.length === 0 ? (
            <p className="text-xs text-muted-foreground/50 italic">No events recorded yet.</p>
          ) : (
            events.map(event => (
              <EventRow key={event.id} event={event} />
            ))
          )}
        </div>
      )}
    </div>
  );
}
