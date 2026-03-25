import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable, outcomesTable, opportunitiesTable, jobsTable, candidateJobMatchesTable, knowledgePatternsTable, knowledgeFeedbackTable } from "@workspace/db/schema";
import { eq, desc, sql } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";
import { getRelevantPatterns } from "./knowledge.js";

const router: IRouter = Router();

const HOOK_PROMPTS: Record<string, string> = {
  direct_job_pitch: "They have openly signalled they are looking for work. Be direct and warm — reference the specific opportunity and why their background fits. Skip the vague flattery.",
  distribution_fix: "They are a freelancer or contractor. Frame this as solving a distribution problem — better clients, more stability, higher-quality projects — not a 'job offer'.",
  trajectory: "They are in career transition or actively upskilling. Acknowledge their direction and position this as accelerating their trajectory.",
  work_recognition: "Recognise a specific thing they built (repo, library, project). The opening should be about their work, not about you.",
  soft_curiosity: "They are passively browsing. Keep it extremely low pressure — express genuine curiosity about their work, mention a specific detail. No 'opportunity' word in the first message.",
  market_insight: "Lead with a market observation that affects them specifically (stack demand, location, company shift). Position yourself as intelligence provider first.",
};

const STATE_TONE: Record<string, string> = {
  URGENT: "Be concise and direct — they need to move fast. Keep it under 80 words.",
  SWITCHING: "Confident and clear — they are already looking. Reference timing.",
  OPENING: "Warm curiosity — probe without pressure. Short, conversational.",
  STABLE: "Very low-key. A single thought-provoking question. Under 60 words. Never ask if they want a job.",
};

const CHANNEL_FORMAT: Record<string, string> = {
  "Email": "Write as a cold email: short subject line (no more than 8 words), then 3-4 short paragraphs.",
  "Twitter/X": "Write as a direct message: under 280 characters, punchy, no fluff.",
  "GitHub DM": "Write as a short GitHub message: technical tone, mention their profile or a specific repo, under 120 words.",
  "LinkedIn": "Write as a LinkedIn InMail: professional but warm, 3 short paragraphs.",
};

const HOOK_DISPLAY_LABELS: Record<string, string> = {
  direct_job_pitch: "Direct Job Pitch",
  distribution_fix: "Distribution Fix",
  trajectory: "Trajectory Play",
  work_recognition: "Work Recognition",
  soft_curiosity: "Soft Curiosity",
  market_insight: "Market Insight",
};

const REPLIED_TYPES = new Set(["replied", "interested"]);
const CALL_BOOKED_TYPES = new Set(["call_booked", "booked"]);
const CONTACTED_TYPES = new Set([
  "replied", "interested", "call_booked", "booked", "placed",
  "not_now", "wrong_timing", "wrong_hook", "comp_mismatch",
  "process_too_slow", "rejected_by_candidate", "no_reply",
]);

/**
 * Select the best hook type for a given channel using the global hook×channel
 * matrix (all outcomes, not just this candidate's) — equivalent to the
 * hook×channel performance data shown in the Intel stats.
 *
 * Phase filtering: candidates in URGENT/SWITCHING phase need action hooks
 * (direct_job_pitch, trajectory), while STABLE/OPENING benefit from passive
 * hooks (soft_curiosity, market_insight, work_recognition).
 */
async function selectBestHook(
  channel: string,
  candidatePhase: string,
  fallbackHook: string | null
): Promise<{ hook: string; rationale: string; replyRate: number | null; confidence: "high" | "medium" | "low" }> {
  const allOutcomes = await db.select().from(outcomesTable);

  const channelOutcomes = allOutcomes.filter((o) => o.channel === channel && o.hookUsed);

  const hookMap = new Map<string, { count: number; replied: number; booked: number }>();
  for (const o of channelOutcomes) {
    if (!o.hookUsed) continue;
    const e = hookMap.get(o.hookUsed) ?? { count: 0, replied: 0, booked: 0 };
    if (CONTACTED_TYPES.has(o.outcomeType)) e.count++;
    if (REPLIED_TYPES.has(o.outcomeType)) e.replied++;
    if (CALL_BOOKED_TYPES.has(o.outcomeType)) e.booked++;
    hookMap.set(o.hookUsed, e);
  }

  const ACTION_HOOKS = new Set(["direct_job_pitch", "trajectory", "distribution_fix"]);
  const PASSIVE_HOOKS = new Set(["soft_curiosity", "market_insight", "work_recognition"]);
  const isActivePhase = candidatePhase === "URGENT" || candidatePhase === "SWITCHING";

  const bestEntry = Array.from(hookMap.entries())
    .filter(([, v]) => v.count >= 2)
    .filter(([hook]) => isActivePhase ? ACTION_HOOKS.has(hook) || true : PASSIVE_HOOKS.has(hook) || true)
    .sort((a, b) => {
      const aRate = a[1].count > 0 ? (a[1].replied + a[1].booked) / a[1].count : 0;
      const bRate = b[1].count > 0 ? (b[1].replied + b[1].booked) / b[1].count : 0;
      if (bRate !== aRate) return bRate - aRate;
      return b[1].count - a[1].count;
    })[0];

  if (bestEntry) {
    const [hook, stats] = bestEntry;
    const replyRate = stats.count > 0 ? Math.round(((stats.replied + stats.booked) / stats.count) * 100) : null;
    const confidence: "high" | "medium" | "low" = stats.count >= 10 ? "high" : stats.count >= 3 ? "medium" : "low";
    const rationale = `Best-performing hook on ${channel} with ${replyRate ?? 0}% reply rate (${stats.count} samples from Intel matrix)`;
    return { hook, rationale, replyRate, confidence };
  }

  const resolved = fallbackHook ?? "soft_curiosity";
  return {
    hook: resolved,
    rationale: `No statistical data for ${channel} yet — using candidate's default hook type`,
    replyRate: null,
    confidence: "low",
  };
}

// POST /api/outreach/generate
router.post("/generate", async (req, res) => {
  const { candidateId, opportunityId, jobId } = req.body as {
    candidateId: string;
    opportunityId?: string | number;
    jobId?: string | number;
  };

  if (!candidateId) {
    res.status(400).json({ error: "candidateId required" });
    return;
  }

  const rows = await db.select().from(candidatesTable).where(eq(candidatesTable.id, Number(candidateId)));
  if (rows.length === 0) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const c = rows[0]!;
  const channel = c.bestChannel ?? "GitHub DM";

  const { hook: selectedHook, rationale: hookRationale, replyRate, confidence: hookConfidence } =
    await selectBestHook(channel, c.state, c.hookType ?? null);

  let opportunity: typeof opportunitiesTable.$inferSelect | null = null;
  let job: typeof jobsTable.$inferSelect | null = null;
  let jobMatch: typeof candidateJobMatchesTable.$inferSelect | null = null;

  if (opportunityId) {
    const oppRows = await db.select().from(opportunitiesTable).where(eq(opportunitiesTable.id, Number(opportunityId)));
    opportunity = oppRows[0] ?? null;
  }

  if (jobId) {
    const jobRows = await db.select().from(jobsTable).where(eq(jobsTable.id, Number(jobId)));
    job = jobRows[0] ?? null;

    if (job) {
      const matchRows = await db
        .select()
        .from(candidateJobMatchesTable)
        .where(eq(candidateJobMatchesTable.jobId, job.id))
        .orderBy(desc(candidateJobMatchesTable.finalMatchScore))
        .limit(1);

      if (matchRows.length > 0 && matchRows[0]!.candidateId === c.id) {
        jobMatch = matchRows[0]!;
      } else {
        const allMatchRows = await db
          .select()
          .from(candidateJobMatchesTable)
          .where(eq(candidateJobMatchesTable.candidateId, c.id));
        jobMatch = allMatchRows.find((m) => m.jobId === job!.id) ?? null;
      }
    }
  }

  const hookGuidance = HOOK_PROMPTS[selectedHook] ?? HOOK_PROMPTS["soft_curiosity"];
  const tonGuidance = STATE_TONE[c.state] ?? STATE_TONE["STABLE"];
  const channelFormat = CHANNEL_FORMAT[channel] ?? CHANNEL_FORMAT["GitHub DM"];
  const stackStr = Array.isArray(c.stack) && c.stack.length > 0 ? c.stack.join(", ") : "unknown stack";

  const isGerman = c.location
    ? /\b(germany|deutschland|münchen|munich|berlin|hamburg|frankfurt|cologne|köln|düsseldorf|stuttgart|leipzig|dresden|dortmund|essen|bremen|hannover|nuremberg|nürnberg|austria|österreich|vienna|wien|switzerland|schweiz|zürich|zurich|bern|basel|graz|linz|salzburg)\b/i.test(c.location)
    : false;
  const languageInstruction = isGerman
    ? "Write in German (Deutsch). All context fields must be woven into the message in German — do not switch languages."
    : "Write in English.";

  const contextUsed: string[] = ["candidate_profile", "hook_selection", "state_tone", "channel_format"];

  const useCase = (c.state === "URGENT" || c.state === "SWITCHING") ? "first_touch" : "first_touch";
  const { positivePatterns, failurePatterns } = await getRelevantPatterns({
    channel,
    phase: c.state,
    useCase,
    limit: 5,
  });

  let knowledgeSection = "";
  const patternIdsUsed: number[] = [];

  if (positivePatterns.length > 0) {
    contextUsed.push("knowledge_patterns");
    knowledgeSection += "\n## Level 2 — Proven Patterns (apply these)\n";
    for (const { pattern } of positivePatterns) {
      patternIdsUsed.push(pattern.id);
      knowledgeSection += `- [${pattern.category.replace(/_/g, " ")}] ${pattern.summary}`;
      if (pattern.whenToUse) knowledgeSection += ` (When: ${pattern.whenToUse})`;
      knowledgeSection += "\n";
    }
  }

  if (failurePatterns.length > 0) {
    contextUsed.push("failure_patterns");
    knowledgeSection += "\n## Level 3 — Caution Layer (avoid these)\n";
    for (const { pattern } of failurePatterns) {
      patternIdsUsed.push(pattern.id);
      knowledgeSection += `- AVOID: ${pattern.summary}`;
      if (pattern.whenNotToUse) knowledgeSection += ` (${pattern.whenNotToUse})`;
      knowledgeSection += "\n";
    }
  }

  let opportunitySection = "";
  if (opportunity) {
    contextUsed.push("opportunity_score", "why_now", "decision_sentence");
    if (opportunity.hookType) contextUsed.push("opportunity_hook_angle");
    const whyNowStr = Array.isArray(opportunity.whyNow) && opportunity.whyNow.length > 0
      ? opportunity.whyNow.slice(0, 3).join("; ")
      : null;
    opportunitySection = `
## Opportunity Context (incorporate naturally into the message)
- Decision sentence: ${opportunity.decisionSentence ?? "N/A"}
- Top why-now reasons: ${whyNowStr ?? "N/A"}
- Recommended action: ${opportunity.recommendedAction ?? "N/A"}
- Recommended hook angle for this opportunity: ${opportunity.hookType ? (HOOK_DISPLAY_LABELS[opportunity.hookType] ?? opportunity.hookType) : "N/A"}
- Opportunity score: ${Math.round(opportunity.opportunityScore * 100)}/100
- Estimated placement value: €${Math.round(opportunity.estimatedFee).toLocaleString()}
- Evidence count: ${opportunity.evidenceCount} (${opportunity.confidenceLevel} confidence)
`;
  }

  let jobSection = "";
  if (job) {
    contextUsed.push("job_role", "urgency_score");
    const stackCoreStr = Array.isArray(job.stackCore) && job.stackCore.length > 0
      ? job.stackCore.join(", ")
      : "N/A";

    let stackFitSection = "";
    if (jobMatch && Array.isArray(jobMatch.whyMatch) && jobMatch.whyMatch.length > 0) {
      contextUsed.push("stack_fit_reasons");
      const topReasons = jobMatch.whyMatch.slice(0, 3);
      stackFitSection = `- Top stack-fit reasons for this candidate: ${topReasons.join("; ")}`;
    }

    jobSection = `
## Role Context (weave into message naturally — don't list, just reference the most relevant detail)
- Role: ${job.title} at ${job.company}
- Core stack required: ${stackCoreStr}
- Urgency score: ${Math.round(job.urgencyScore * 100)}/100 — ${job.urgencyScore >= 0.8 ? "filling fast" : job.urgencyScore >= 0.5 ? "moderate urgency" : "no deadline pressure"}
- Remote type: ${job.remoteType}
- Seniority: ${job.seniority}
${stackFitSection}
`;
  }

  const evidenceCount = c.evidenceCount ?? 0;
  const confidenceLevel: "high" | "medium" | "low" =
    evidenceCount >= 4 ? "high" : evidenceCount >= 2 ? "medium" : "low";

  const systemPrompt = `You are a senior technical recruiter writing hyper-personalised outreach for the European tech market.
Your goal: get a reply. Not to immediately offer a job. Build curiosity and rapport first.

Rules:
- NEVER use the word "opportunity" in the first message.
- NEVER say "I came across your profile".
- NEVER use hollow praise ("impressive background", "great work").
- Reference something specific about the candidate if possible.
- Sound like a human, not an ATS.
- Be concise. Respect their time. Maximum 5 sentences.
- No filler phrases.
- ${languageInstruction}`;

  const userPrompt = `## Level 1 — Hard Context (candidate profile, role, company, channel)
Name: ${c.fullName ?? c.username}
Username: @${c.username}
Role: ${c.role ?? "Software Developer"}
Location: ${c.location ?? "EU remote"}
Stack: ${stackStr}
Archetype: ${c.candidateType}
Market state (phase): ${c.state}
Switch reason / bio signal: ${c.switchReason ?? "No explicit signal"}
Notes: ${c.notes ?? "None"}
Qualification score: ${c.qualificationScore ?? "N/A"}/100
Evidence count: ${evidenceCount} signals (${confidenceLevel} confidence)
${c.positiveSignals && c.positiveSignals.length > 0 ? `Positive signals: ${c.positiveSignals.join(", ")}` : ""}${opportunitySection}${jobSection}${knowledgeSection}
## Hook Selection
Best outreach channel: ${channel}
Selected hook type: ${HOOK_DISPLAY_LABELS[selectedHook] ?? selectedHook}
Hook rationale: ${hookRationale}

Hook instruction: ${hookGuidance}

## Tone & Format
Tone instruction (based on market state/phase):
${tonGuidance}

Format instruction (based on channel):
${channelFormat}

## Generate Message
Write the outreach message. Maximum 5 sentences. No filler. Apply the proven patterns from Level 2 and avoid the failure patterns from Level 3 if provided.

Before outputting (internal check only): Does the opening avoid banned phrases? Is it under the word limit? Does it reference something specific? Is it in the correct language?

Output only the final message — no preamble, no explanation, no labels.`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 1024,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const choice = completion.choices[0];
    req.log.info({ finish_reason: choice?.finish_reason, content_len: choice?.message?.content?.length }, "openai response");

    const message = choice?.message?.content ?? choice?.message?.refusal ?? "";

    if (!message) {
      req.log.warn({ choice }, "empty message from openai");
    }

    if (patternIdsUsed.length > 0 && message) {
      await db.insert(knowledgeFeedbackTable).values({
        candidateId: c.id,
        observedPattern: `${selectedHook} on ${channel}`,
        observedOutcome: "outreach_generated",
        outreachContext: {
          channel,
          hookUsed: selectedHook,
          phase: c.state,
          patternIdsUsed,
        },
        confidence: 0.5,
        shouldAffectScoring: false,
        isPositive: true,
      });

      await db.update(knowledgePatternsTable)
        .set({
          usedInOutreachCount: sql`used_in_outreach_count + 1`,
          updatedAt: new Date(),
        })
        .where(
          eq(knowledgePatternsTable.id, patternIdsUsed[0]!)
        );
    }

    res.json({
      message,
      hookType: c.hookType,
      bestChannel: c.bestChannel,
      state: c.state,
      candidateName: c.fullName ?? c.username,
      selectedHook,
      hookRationale,
      replyRate,
      contextUsed,
      confidenceLevel,
      knowledgePatternsUsed: patternIdsUsed.length,
      patternIdsUsed,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err }, "outreach generation failed");
    res.status(500).json({ error: msg });
  }
});

// GET /api/outreach/best-hook — pre-flight hook recommendation
router.get("/best-hook", async (req, res) => {
  const { candidateId, channel } = req.query as { candidateId?: string; channel?: string };

  if (!candidateId) {
    res.status(400).json({ error: "candidateId required" });
    return;
  }

  const rows = await db.select().from(candidatesTable).where(eq(candidatesTable.id, Number(candidateId)));
  if (rows.length === 0) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const c = rows[0]!;
  const resolvedChannel = channel ?? c.bestChannel ?? "GitHub DM";

  const result = await selectBestHook(resolvedChannel, c.state, c.hookType ?? null);

  res.json({
    ...result,
    channel: resolvedChannel,
    hookLabel: HOOK_DISPLAY_LABELS[result.hook] ?? result.hook,
  });
});

export default router;
