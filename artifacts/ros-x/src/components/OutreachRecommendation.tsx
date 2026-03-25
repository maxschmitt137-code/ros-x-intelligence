import { clsx } from "clsx";
import { MessageSquare, Radio, Ban, Flame, Zap } from "lucide-react";

interface OutreachRecommendationProps {
  hookType: string | null | undefined;
  bestChannel: string | null | undefined;
  candidateType: string | null | undefined;
  switchReason: string | null | undefined;
  state: string | null | undefined;
  compact?: boolean;
  templateName?: string | null;
}

interface Recommendation {
  primaryHook: string;
  primaryChannel: string;
  secondaryChannel: string;
  tone: string;
  doNotDo: string;
}

const HOOK_LABELS: Record<string, string> = {
  direct_job_pitch: "Direct Job Pitch",
  soft_curiosity: "Soft Curiosity",
  trajectory: "Trajectory — Reference their career arc",
  distribution_fix: "Distribution Fix — Niche them into the role",
};

const CHANNEL_SECONDARY: Record<string, string> = {
  Email: "GitHub DM",
  "GitHub DM": "LinkedIn",
  LinkedIn: "Email",
  "Twitter/X": "GitHub DM",
  Dribbble: "LinkedIn",
};

const TONE_BY_STATE: Record<string, string> = {
  SWITCHING: "Direct & concrete — they're actively looking. Lead with specifics.",
  OPENING: "Warm curiosity — plant a seed. Don't oversell yet.",
  URGENT: "Fast and action-oriented. They need to move. Match the urgency.",
  STABLE: "Long game. Light touch. Reference their work, not your need.",
};

const DO_NOT_DO_BY_TYPE: Record<string, string> = {
  "Active Hunter": "Don't be vague — they're reading 10 messages a day. Specificity wins.",
  "Dark Talent": "Don't start with compensation. They don't think they're for sale.",
  "Passive Builder": "Don't pitch seniority or title. Lead with technical challenge.",
  "Freelance Contractor": "Don't push permanence too early. Meet them where they are.",
  "Upskilling Switcher": "Don't highlight what they lack. Reframe it as potential.",
  "Prestige Seeker": "Don't undersell the brand or team. Prestige is their currency.",
  "Security First": "Don't skip financial details. Stability is the hook.",
};

function deriveRecommendation(
  hookType: string | null | undefined,
  bestChannel: string | null | undefined,
  candidateType: string | null | undefined,
  switchReason: string | null | undefined,
  state: string | null | undefined
): Recommendation {
  const hook = hookType ?? "soft_curiosity";
  const channel = bestChannel ?? "GitHub DM";
  const type = candidateType ?? "Passive Builder";
  const st = state ?? "STABLE";

  const primaryHook = HOOK_LABELS[hook] ?? hook;
  const primaryChannel = channel;
  const secondaryChannel = CHANNEL_SECONDARY[channel] ?? "Email";
  const tone = TONE_BY_STATE[st] ?? TONE_BY_STATE.STABLE;
  const doNotDo = DO_NOT_DO_BY_TYPE[type] ?? "Don't use a generic template — personalize from their actual work.";

  return { primaryHook, primaryChannel, secondaryChannel, tone, doNotDo };
}

export function OutreachRecommendation({
  hookType,
  bestChannel,
  candidateType,
  switchReason,
  state,
  compact = false,
  templateName,
}: OutreachRecommendationProps) {
  const rec = deriveRecommendation(hookType, bestChannel, candidateType, switchReason, state);

  if (compact) {
    return (
      <div className="flex items-center gap-3 text-xs flex-wrap">
        <span className="flex items-center gap-1 text-primary">
          <Zap className="w-3 h-3" />
          {rec.primaryHook.split(" — ")[0]}
        </span>
        <span className="text-muted-foreground">via</span>
        <span className="text-warning">{rec.primaryChannel}</span>
        <span className="text-muted-foreground">or {rec.secondaryChannel}</span>
      </div>
    );
  }

  return (
    <div className="bg-secondary/20 border border-border/30 rounded-xl p-3 space-y-2.5 text-xs">
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <MessageSquare className="w-3.5 h-3.5 text-primary" />
        <span className="font-mono font-semibold text-white text-[11px] uppercase tracking-wider">Outreach Recommendation</span>
        {templateName && (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/30">{templateName}</span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2">
        <div className="flex items-start gap-2">
          <Flame className="w-3 h-3 text-primary shrink-0 mt-0.5" />
          <div>
            <span className="text-muted-foreground">Hook: </span>
            <span className="text-white">{rec.primaryHook}</span>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Radio className="w-3 h-3 text-warning shrink-0 mt-0.5" />
          <div>
            <span className="text-muted-foreground">Primary: </span>
            <span className="text-warning">{rec.primaryChannel}</span>
            <span className="text-muted-foreground"> · Secondary: </span>
            <span className="text-muted-foreground/80">{rec.secondaryChannel}</span>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <MessageSquare className="w-3 h-3 text-success shrink-0 mt-0.5" />
          <div>
            <span className="text-muted-foreground">Tone: </span>
            <span className="text-white/80">{rec.tone}</span>
          </div>
        </div>

        <div className="flex items-start gap-2 pt-1 border-t border-border/20">
          <Ban className="w-3 h-3 text-destructive shrink-0 mt-0.5" />
          <div>
            <span className="text-destructive font-medium">Don't: </span>
            <span className="text-muted-foreground">{rec.doNotDo}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
