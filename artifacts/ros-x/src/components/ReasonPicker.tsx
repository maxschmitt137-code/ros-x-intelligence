import { useState } from "react";
import { X, ChevronDown } from "lucide-react";
import { clsx } from "clsx";

const PARK_REASONS = [
  { value: "no_switch_signal", label: "No switch signal" },
  { value: "too_early", label: "Too early — check back later" },
  { value: "wrong_stack", label: "Wrong stack for current roles" },
  { value: "location_mismatch", label: "Location mismatch" },
  { value: "low_confidence", label: "Low confidence score" },
  { value: "already_placed", label: "Already placed elsewhere" },
  { value: "other", label: "Other" },
];

const REJECT_REASONS = [
  { value: "not_qualified", label: "Not qualified enough" },
  { value: "wrong_stack", label: "Wrong stack — not a fit" },
  { value: "red_flags", label: "Too many red flags" },
  { value: "duplicate", label: "Duplicate profile" },
  { value: "comp_mismatch", label: "Comp expectations mismatch" },
  { value: "not_open", label: "Not open to new roles" },
  { value: "other", label: "Other" },
];

type Action = "parked" | "rejected";

type Props = {
  action: Action;
  candidateName: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  loading?: boolean;
};

export function ReasonPicker({ action, candidateName, onConfirm, onCancel, loading }: Props) {
  const [selectedReason, setSelectedReason] = useState<string>("");
  const reasons = action === "parked" ? PARK_REASONS : REJECT_REASONS;
  const label = action === "parked" ? "Park" : "Reject";
  const colorClass = action === "parked"
    ? "text-warning border-warning/30 bg-warning/10"
    : "text-destructive border-destructive/30 bg-destructive/10";
  const buttonClass = action === "parked"
    ? "bg-warning/20 hover:bg-warning/30 border-warning/40 text-warning"
    : "bg-destructive/20 hover:bg-destructive/30 border-destructive/40 text-destructive";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className={clsx("text-base font-bold mb-0.5", action === "rejected" ? "text-destructive" : "text-warning")}>
              {label} Candidate
            </h3>
            <p className="text-sm text-muted-foreground">{candidateName}</p>
          </div>
          <button onClick={onCancel} className="p-1.5 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hover:text-white shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
            Reason <span className="text-muted-foreground/50">(required)</span>
          </label>
          <div className="relative">
            <select
              value={selectedReason}
              onChange={e => setSelectedReason(e.target.value)}
              className={clsx(
                "w-full appearance-none pl-3 pr-9 py-2.5 rounded-xl border text-sm font-medium bg-card transition-colors focus:outline-none focus:ring-1",
                selectedReason ? colorClass : "border-border text-muted-foreground focus:ring-primary/50 focus:border-primary/50"
              )}
            >
              <option value="">Select a reason…</option>
              {reasons.map(r => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            onClick={onCancel}
            className="flex-1 py-2 rounded-xl border border-border/50 bg-secondary/50 hover:bg-secondary text-sm font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => selectedReason && onConfirm(selectedReason)}
            disabled={!selectedReason || loading}
            className={clsx(
              "flex-1 py-2 rounded-xl border text-sm font-bold transition-all",
              buttonClass,
              (!selectedReason || loading) && "opacity-50 cursor-not-allowed"
            )}
          >
            {loading ? "Saving…" : `Confirm ${label}`}
          </button>
        </div>
      </div>
    </div>
  );
}
