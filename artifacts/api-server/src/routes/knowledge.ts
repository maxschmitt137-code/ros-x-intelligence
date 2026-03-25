import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  knowledgeSourcesTable,
  knowledgePatternsTable,
  knowledgeFeedbackTable,
} from "@workspace/db/schema";
import { knowledgeEntriesTable } from "../../../../lib/db/src/schema/knowledge.js";
import { eq, desc, and, lt, gte, or, isNull, sql } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router();

// ─── Category decay rates (per day as fraction) ──────────────────────────────
const CATEGORY_DECAY_RATES: Record<string, number> = {
  market_signal: 0.05,
  timing_signal: 0.04,
  hook_pattern: 0.015,
  message_structure: 0.01,
  channel_strategy: 0.012,
  candidate_persona: 0.008,
  objection_pattern: 0.01,
  conversion_pattern: 0.008,
  company_signal: 0.03,
  failure_pattern: 0.01,
  outcome_learning: 0.02,
};

const TIER_WEIGHTS: Record<string, number> = {
  tier_1: 1.0,
  tier_2: 0.85,
  tier_3: 0.65,
  tier_4: 0.5,
};

// ─── Extraction schema (hard output contract) ─────────────────────────────────
const EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    insights: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: [
              "hook_pattern", "message_structure", "candidate_persona",
              "channel_strategy", "timing_signal", "market_signal",
              "objection_pattern", "conversion_pattern", "company_signal",
              "failure_pattern", "outcome_learning",
            ],
          },
          title: { type: "string" },
          summary: { type: "string" },
          applicable_to: {
            type: "object",
            properties: {
              channel: { type: "array", items: { type: "string" } },
              seniority: { type: "array", items: { type: "string" } },
              candidatePhase: { type: "array", items: { type: "string" } },
              industry: { type: "array", items: { type: "string" } },
              function: { type: "array", items: { type: "string" } },
            },
          },
          pattern: {
            type: "object",
            properties: {
              hookStyle: { type: "string" },
              tone: { type: "string" },
              ctaStyle: { type: "string" },
            },
          },
          evidence: {
            type: "object",
            properties: {
              confidence: { type: "number" },
              sourceExcerpt: { type: "string" },
            },
          },
          use_case: {
            type: "string",
            enum: ["first_touch", "follow_up", "re_engage", "post_reply_nurture", "closing"],
          },
          when_to_use: { type: "string" },
          when_not_to_use: { type: "string" },
        },
        required: ["category", "title", "summary", "use_case"],
      },
    },
  },
  required: ["insights"],
};

// ─── Pattern engine helpers ───────────────────────────────────────────────────

export async function reinforcePattern(patternId: number, isPositive: boolean) {
  const [pattern] = await db
    .select()
    .from(knowledgePatternsTable)
    .where(eq(knowledgePatternsTable.id, patternId));

  if (!pattern) return;

  const delta = isPositive ? 0.05 : -0.08;
  const newConfidence = Math.max(0, Math.min(1, pattern.confidenceScore + delta));
  const newStrength = Math.max(0, Math.min(1, pattern.strengthScore + (isPositive ? 0.04 : -0.06)));

  await db.update(knowledgePatternsTable)
    .set({
      confidenceScore: newConfidence,
      strengthScore: newStrength,
      evidenceCount: pattern.evidenceCount + 1,
      positiveOutcomeCount: isPositive ? pattern.positiveOutcomeCount + 1 : pattern.positiveOutcomeCount,
      negativeOutcomeCount: !isPositive ? pattern.negativeOutcomeCount + 1 : pattern.negativeOutcomeCount,
      lastReinforcedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(knowledgePatternsTable.id, patternId));
}

export async function applyDecay() {
  const patterns = await db.select().from(knowledgePatternsTable)
    .where(eq(knowledgePatternsTable.status, "approved"));

  const now = Date.now();
  const updates: Promise<unknown>[] = [];

  for (const pattern of patterns) {
    const lastActivity = pattern.lastReinforcedAt ?? pattern.updatedAt;
    const daysSinceActivity = (now - lastActivity.getTime()) / (1000 * 60 * 60 * 24);

    if (daysSinceActivity < 1) continue;

    const decayRate = CATEGORY_DECAY_RATES[pattern.category] ?? 0.02;
    const decayAmount = decayRate * daysSinceActivity;
    const newConfidence = Math.max(0, pattern.confidenceScore - decayAmount);

    if (Math.abs(newConfidence - pattern.confidenceScore) > 0.001) {
      updates.push(
        db.update(knowledgePatternsTable)
          .set({ confidenceScore: newConfidence, updatedAt: new Date() })
          .where(eq(knowledgePatternsTable.id, pattern.id))
      );
    }
  }

  await Promise.all(updates);
  return { decayed: updates.length };
}

// ─── Relevance-based pattern injection ───────────────────────────────────────

export async function getRelevantPatterns(opts: {
  channel?: string;
  seniority?: string;
  phase?: string;
  useCase?: string;
  limit?: number;
}) {
  await applyDecay();

  const approved = await db
    .select()
    .from(knowledgePatternsTable)
    .where(eq(knowledgePatternsTable.status, "approved"));

  const { channel, seniority, phase, useCase, limit = 5 } = opts;

  const scored = approved.map((p) => {
    let relevanceScore = 0;
    const applicable = (p.applicableTo ?? {}) as {
      channel?: string[];
      seniority?: string[];
      candidatePhase?: string[];
      useCase?: string[];
    };

    if (channel && applicable.channel && applicable.channel.includes(channel)) relevanceScore += 2;
    if (seniority && applicable.seniority && applicable.seniority.includes(seniority)) relevanceScore += 1.5;
    if (phase && applicable.candidatePhase && applicable.candidatePhase.includes(phase)) relevanceScore += 1.5;
    if (useCase && p.useCase === useCase) relevanceScore += 2;

    const tierWeight = TIER_WEIGHTS[p.sourceTier] ?? 0.5;
    const finalScore = (p.strengthScore * tierWeight * (relevanceScore + 1)) * p.confidenceScore;

    return { pattern: p, finalScore, tierWeight, relevanceScore };
  });

  scored.sort((a, b) => b.finalScore - a.finalScore);

  const positivePatterns = scored
    .filter((s) => s.pattern.category !== "failure_pattern")
    .slice(0, limit);

  const failurePatterns = scored
    .filter((s) => s.pattern.category === "failure_pattern")
    .slice(0, 3);

  return { positivePatterns, failurePatterns };
}

// ─── Auto-learning from outcomes ─────────────────────────────────────────────

export async function autoLearnFromOutcome(opts: {
  candidateId: number;
  outcomeType: string;
  channel?: string | null;
  hookUsed?: string | null;
  candidatePhase?: string;
  candidateSeniority?: string;
  sourceTier?: "tier_1" | "tier_2" | "tier_3" | "tier_4";
}) {
  const POSITIVE_OUTCOMES = new Set(["replied", "interested", "call_booked", "booked", "placed"]);
  const isPositive = POSITIVE_OUTCOMES.has(opts.outcomeType);

  const hookStr = opts.hookUsed ?? "unknown_hook";
  const channelStr = opts.channel ?? "unknown_channel";
  const confidence = opts.outcomeType === "placed" ? 0.9
    : opts.outcomeType === "call_booked" || opts.outcomeType === "booked" ? 0.8
    : isPositive ? 0.65
    : 0.6;

  const title = isPositive
    ? `${hookStr} → ${opts.outcomeType} on ${channelStr}`
    : `${hookStr} → no conversion on ${channelStr} (${opts.outcomeType})`;

  const summary = isPositive
    ? `Pattern observed: ${hookStr} hook via ${channelStr} resulted in ${opts.outcomeType}. Candidate phase: ${opts.candidatePhase ?? "unknown"}.`
    : `Failure pattern: ${hookStr} hook via ${channelStr} resulted in ${opts.outcomeType}. May indicate hook/channel mismatch for this candidate type.`;

  const sourceTier = opts.sourceTier ?? "tier_2";
  const category = isPositive ? "outcome_learning" as const : "failure_pattern" as const;

  let [source] = await db.insert(knowledgeSourcesTable).values({
    sourceType: opts.outcomeType === "placed" ? "placement_auto" : "outcome_auto",
    sourceTier,
    title: `Auto: ${title}`,
    candidateId: opts.candidateId,
  }).returning();

  if (!source) return null;

  const [entry] = await db.insert(knowledgeEntriesTable).values({
    sourceId: source.id,
    category,
    status: "draft",
    title,
    summary,
    confidenceScore: confidence,
    actionabilityScore: isPositive ? 0.7 : 0.8,
    sourceTier,
    applicableTo: {
      channel: opts.channel ? [opts.channel] : [],
      candidatePhase: opts.candidatePhase ? [opts.candidatePhase] : [],
      seniority: opts.candidateSeniority ? [opts.candidateSeniority] : [],
    },
    pattern: { hookStyle: hookStr },
    isAutoGenerated: true,
  }).returning();

  if (!entry) return null;

  if (confidence > 0.6) {
    const applicableTo: {
      channel?: string[];
      seniority?: string[];
      candidatePhase?: string[];
    } = {};
    if (opts.channel) applicableTo.channel = [opts.channel];
    if (opts.candidateSeniority) applicableTo.seniority = [opts.candidateSeniority];
    if (opts.candidatePhase) applicableTo.candidatePhase = [opts.candidatePhase];

    const [pattern] = await db.insert(knowledgePatternsTable).values({
      entryId: entry.id,
      sourceId: source.id,
      patternType: isPositive ? "hook_rule" : "avoidance_rule",
      status: "draft",
      title,
      summary,
      whenToUse: isPositive ? `When using ${hookStr} hook on ${channelStr}` : undefined,
      whenNotToUse: !isPositive ? `Avoid ${hookStr} hook on ${channelStr} — consistently low conversion` : undefined,
      category,
      patternPayload: { hookUsed: hookStr, channel: channelStr, outcomeType: opts.outcomeType },
      applicableTo,
      useCase: "first_touch",
      strengthScore: isPositive ? confidence * 0.8 : 0.7,
      confidenceScore: confidence,
      sourceTier,
      decayRate: CATEGORY_DECAY_RATES[category] ?? 0.02,
      lastReinforcedAt: new Date(),
      positiveOutcomeCount: isPositive ? 1 : 0,
      negativeOutcomeCount: !isPositive ? 1 : 0,
    }).returning();

    await db.insert(knowledgeFeedbackTable).values({
      patternId: pattern?.id ?? null,
      entryId: entry.id,
      candidateId: opts.candidateId,
      observedPattern: `${hookStr} on ${channelStr}`,
      observedOutcome: opts.outcomeType,
      possibleInterpretations: isPositive
        ? [`${hookStr} resonates with ${opts.candidatePhase ?? "this"} phase candidates on ${channelStr}`]
        : [`${hookStr} may not work on ${channelStr}`, "timing or persona mismatch possible"],
      confidence,
      shouldAffectScoring: confidence > 0.6,
      impactScore: isPositive ? confidence : -confidence,
      outcomeType: opts.outcomeType,
      isPositive,
      outreachContext: {
        channel: opts.channel ?? undefined,
        hookUsed: opts.hookUsed ?? undefined,
        phase: opts.candidatePhase,
        seniority: opts.candidateSeniority,
      },
    });
  }

  return entry;
}

// ─── GET /api/knowledge/entries ───────────────────────────────────────────────
router.get("/entries", async (req, res) => {
  await applyDecay();

  const { status, category, tab } = req.query as {
    status?: string;
    category?: string;
    tab?: string;
  };

  let entries = await db
    .select()
    .from(knowledgeEntriesTable)
    .orderBy(desc(knowledgeEntriesTable.confidenceScore));

  if (status) {
    entries = entries.filter((e) => e.status === status);
  }
  if (category) {
    entries = entries.filter((e) => e.category === category);
  }
  if (tab === "auto_learned") {
    entries = entries.filter((e) => e.isAutoGenerated);
  } else if (tab === "top_performing") {
    entries = entries.filter((e) => e.status === "approved" && e.confidenceScore >= 0.7);
  } else if (tab === "needs_review") {
    entries = entries.filter((e) => e.status === "draft");
  }

  res.json(
    entries.map((e) => ({
      ...e,
      needsReinforcement: e.confidenceScore < 0.4 && e.lastAppliedAt != null &&
        (Date.now() - new Date(e.lastAppliedAt).getTime()) > 30 * 24 * 60 * 60 * 1000,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
      lastAppliedAt: e.lastAppliedAt?.toISOString() ?? null,
    }))
  );
});

// ─── GET /api/knowledge/patterns ─────────────────────────────────────────────
router.get("/patterns", async (_req, res) => {
  await applyDecay();

  const patterns = await db
    .select()
    .from(knowledgePatternsTable)
    .orderBy(desc(knowledgePatternsTable.strengthScore));

  res.json(
    patterns.map((p) => ({
      ...p,
      needsReinforcement: p.confidenceScore < 0.4 && p.lastReinforcedAt != null &&
        (Date.now() - new Date(p.lastReinforcedAt).getTime()) > 30 * 24 * 60 * 60 * 1000,
      tierWeight: TIER_WEIGHTS[p.sourceTier] ?? 0.5,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      lastReinforcedAt: p.lastReinforcedAt?.toISOString() ?? null,
    }))
  );
});

// ─── GET /api/knowledge/metrics ──────────────────────────────────────────────
router.get("/metrics", async (_req, res) => {
  const allEntries = await db.select().from(knowledgeEntriesTable);
  const allPatterns = await db.select().from(knowledgePatternsTable);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const metrics = {
    totalEntries: allEntries.length,
    approvedEntries: allEntries.filter((e) => e.status === "approved").length,
    draftEntries: allEntries.filter((e) => e.status === "draft").length,
    autoLearnedEntries: allEntries.filter((e) => e.isAutoGenerated).length,
    activePatterns: allPatterns.filter((p) => p.status === "approved").length,
    highConfidencePatterns: allPatterns.filter((p) => p.confidenceScore >= 0.7 && p.status === "approved").length,
    reinforcedLast7Days: allPatterns.filter((p) => p.lastReinforcedAt && new Date(p.lastReinforcedAt) >= sevenDaysAgo).length,
    needsReview: allEntries.filter((e) => e.status === "draft").length,
  };

  res.json(metrics);
});

// ─── PATCH /api/knowledge/entries/:id/status ─────────────────────────────────
router.patch("/entries/:id/status", async (req, res) => {
  const id = parseInt(req.params["id"] ?? "0", 10);
  const { status } = req.body as { status: string };

  if (!["draft", "approved", "rejected"].includes(status)) {
    res.status(400).json({ error: "status must be draft, approved, or rejected" });
    return;
  }

  const [updated] = await db
    .update(knowledgeEntriesTable)
    .set({ status: status as "draft" | "approved" | "rejected", updatedAt: new Date() })
    .where(eq(knowledgeEntriesTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }

  res.json({ ...updated, createdAt: updated.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() });
});

// ─── PATCH /api/knowledge/patterns/:id/status ────────────────────────────────
router.patch("/patterns/:id/status", async (req, res) => {
  const id = parseInt(req.params["id"] ?? "0", 10);
  const { status } = req.body as { status: string };

  if (!["draft", "approved", "rejected"].includes(status)) {
    res.status(400).json({ error: "status must be draft, approved, or rejected" });
    return;
  }

  const [updated] = await db
    .update(knowledgePatternsTable)
    .set({ status: status as "draft" | "approved" | "rejected", updatedAt: new Date() })
    .where(eq(knowledgePatternsTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Pattern not found" });
    return;
  }

  res.json({ ...updated, createdAt: updated.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() });
});

// ─── POST /api/knowledge/upload ──────────────────────────────────────────────
router.post("/upload", async (req, res) => {
  const { content, title, fileType, sourceTier } = req.body as {
    content: string;
    title: string;
    fileType?: string;
    sourceTier?: "tier_3" | "tier_4";
  };

  if (!content || !title) {
    res.status(400).json({ error: "content and title required" });
    return;
  }

  const resolvedTier = sourceTier ?? "tier_4";

  const [source] = await db.insert(knowledgeSourcesTable).values({
    sourceType: "pdf_upload",
    sourceTier: resolvedTier,
    title,
    originalContent: content,
    fileType: fileType ?? "text",
  }).returning();

  if (!source) {
    res.status(500).json({ error: "Failed to create knowledge source" });
    return;
  }

  const MAX_CHUNK_SIZE = 2000;
  const chunks: string[] = [];
  const words = content.split(/\s+/);
  let current = "";
  for (const word of words) {
    if ((current + " " + word).length > MAX_CHUNK_SIZE && current.length > 0) {
      chunks.push(current.trim());
      current = word;
    } else {
      current += (current ? " " : "") + word;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  let extractedInsights: Array<{
    category: string;
    title: string;
    summary: string;
    applicable_to?: Record<string, string[]>;
    pattern?: Record<string, string>;
    evidence?: { confidence?: number; sourceExcerpt?: string };
    use_case?: string;
    when_to_use?: string;
    when_not_to_use?: string;
  }> = [];
  const warnings: string[] = [];

  for (const chunk of chunks.slice(0, 5)) {
    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        max_completion_tokens: 2048,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "knowledge_extraction",
            strict: true,
            schema: EXTRACTION_SCHEMA,
          },
        },
        messages: [
          {
            role: "system",
            content: `You are a knowledge extraction engine for a recruiting intelligence system. Extract actionable insights from the provided text. Focus on patterns that help improve outreach effectiveness, candidate engagement, timing, and channel selection. Each insight must be concrete, actionable, and applicable to technical recruiting in the European market.`,
          },
          {
            role: "user",
            content: `Extract knowledge insights from this text:\n\n${chunk}`,
          },
        ],
      });

      const raw = completion.choices[0]?.message?.content;
      if (!raw) {
        warnings.push("Empty response from AI for a chunk");
        continue;
      }

      try {
        const parsed = JSON.parse(raw) as { insights?: typeof extractedInsights };
        if (Array.isArray(parsed.insights)) {
          extractedInsights = extractedInsights.concat(parsed.insights);
        } else {
          warnings.push("Malformed AI response: no insights array");
        }
      } catch {
        warnings.push("Failed to parse AI response JSON");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`AI extraction error: ${msg}`);
    }
  }

  let inserted = 0;
  let duplicates = 0;

  for (const insight of extractedInsights) {
    if (!insight.category || !insight.title || !insight.summary) {
      warnings.push(`Skipped malformed insight: missing required fields`);
      continue;
    }

    const existingEntries = await db
      .select()
      .from(knowledgeEntriesTable)
      .where(eq(knowledgeEntriesTable.title, insight.title));

    if (existingEntries.length > 0) {
      duplicates++;
      continue;
    }

    try {
      const [entry] = await db.insert(knowledgeEntriesTable).values({
        sourceId: source.id,
        category: insight.category as "hook_pattern" | "message_structure" | "candidate_persona" | "channel_strategy" | "timing_signal" | "market_signal" | "objection_pattern" | "conversion_pattern" | "company_signal" | "failure_pattern" | "outcome_learning",
        status: "draft",
        title: insight.title,
        summary: insight.summary,
        sourceExcerpt: insight.evidence?.sourceExcerpt ?? null,
        confidenceScore: insight.evidence?.confidence ?? 0.5,
        actionabilityScore: 0.6,
        sourceTier: resolvedTier,
        applicableTo: insight.applicable_to ?? {},
        pattern: insight.pattern ?? {},
        isAutoGenerated: false,
      }).returning();

      if (entry && insight.use_case && (insight.evidence?.confidence ?? 0.5) >= 0.5) {
        await db.insert(knowledgePatternsTable).values({
          entryId: entry.id,
          sourceId: source.id,
          patternType: insight.category === "failure_pattern" ? "avoidance_rule" : "hook_rule",
          status: "draft",
          title: insight.title,
          summary: insight.summary,
          whenToUse: insight.when_to_use ?? null,
          whenNotToUse: insight.when_not_to_use ?? null,
          category: entry.category,
          patternPayload: insight.pattern ?? {},
          applicableTo: insight.applicable_to ?? {},
          useCase: (insight.use_case ?? "first_touch") as "first_touch" | "follow_up" | "re_engage" | "post_reply_nurture" | "closing",
          strengthScore: (insight.evidence?.confidence ?? 0.5) * 0.8,
          confidenceScore: insight.evidence?.confidence ?? 0.5,
          sourceTier: resolvedTier,
          decayRate: CATEGORY_DECAY_RATES[insight.category] ?? 0.02,
        });
      }

      inserted++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`Failed to insert insight: ${msg}`);
    }
  }

  res.json({
    sourceId: source.id,
    chunksAnalyzed: Math.min(chunks.length, 5),
    insightsExtracted: extractedInsights.length,
    duplicatesFound: duplicates,
    draftsCreated: inserted,
    approvedCount: 0,
    warnings,
  });
});

// ─── POST /api/knowledge/manual ──────────────────────────────────────────────
router.post("/manual", async (req, res) => {
  const { title, summary, category, sourceTier, applicableTo, pattern, useCase } = req.body as {
    title: string;
    summary: string;
    category: string;
    sourceTier?: string;
    applicableTo?: Record<string, string[]>;
    pattern?: Record<string, string>;
    useCase?: string;
  };

  if (!title || !summary || !category) {
    res.status(400).json({ error: "title, summary, category required" });
    return;
  }

  const tier = (sourceTier as "tier_3" | "tier_4") ?? "tier_3";

  const [source] = await db.insert(knowledgeSourcesTable).values({
    sourceType: "manual_note",
    sourceTier: tier,
    title,
  }).returning();

  if (!source) {
    res.status(500).json({ error: "Failed to create source" });
    return;
  }

  const [entry] = await db.insert(knowledgeEntriesTable).values({
    sourceId: source.id,
    category: category as "hook_pattern",
    status: "draft",
    title,
    summary,
    confidenceScore: 0.6,
    actionabilityScore: 0.7,
    sourceTier: tier,
    applicableTo: applicableTo ?? {},
    pattern: pattern ?? {},
    isAutoGenerated: false,
  }).returning();

  if (!entry) {
    res.status(500).json({ error: "Failed to create entry" });
    return;
  }

  const [kPattern] = await db.insert(knowledgePatternsTable).values({
    entryId: entry.id,
    sourceId: source.id,
    patternType: "hook_rule",
    status: "draft",
    title,
    summary,
    category: entry.category,
    patternPayload: pattern ?? {},
    applicableTo: applicableTo ?? {},
    useCase: (useCase ?? "first_touch") as "first_touch",
    strengthScore: 0.5,
    confidenceScore: 0.6,
    sourceTier: tier,
    decayRate: CATEGORY_DECAY_RATES[category] ?? 0.02,
  }).returning();

  res.status(201).json({
    entry: {
      ...entry,
      createdAt: entry.createdAt.toISOString(),
      updatedAt: entry.updatedAt.toISOString(),
    },
    pattern: kPattern ? {
      ...kPattern,
      createdAt: kPattern.createdAt.toISOString(),
      updatedAt: kPattern.updatedAt.toISOString(),
    } : null,
  });
});

// ─── GET /api/knowledge/sources ──────────────────────────────────────────────
router.get("/sources", async (_req, res) => {
  const sources = await db
    .select()
    .from(knowledgeSourcesTable)
    .orderBy(desc(knowledgeSourcesTable.createdAt));

  res.json(sources.map((s) => ({
    ...s,
    createdAt: s.createdAt.toISOString(),
  })));
});

// ─── GET /api/knowledge/feedback ─────────────────────────────────────────────
router.get("/feedback", async (_req, res) => {
  const feedback = await db
    .select()
    .from(knowledgeFeedbackTable)
    .orderBy(desc(knowledgeFeedbackTable.createdAt))
    .limit(50);

  res.json(feedback.map((f) => ({
    ...f,
    createdAt: f.createdAt.toISOString(),
  })));
});

export default router;
