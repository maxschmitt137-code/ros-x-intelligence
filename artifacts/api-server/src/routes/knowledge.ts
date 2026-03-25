import { Router, type IRouter, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { knowledgeEntriesTable } from "@workspace/db/schema";
import { desc } from "drizzle-orm";
import { openai } from "@workspace/integrations-openai-ai-server";
import multer from "multer";
import { createRequire } from "node:module";
const _require = createRequire(import.meta.url);
const pdfParse = _require("pdf-parse") as (buffer: Buffer, options?: Record<string, unknown>) => Promise<{ text: string; numpages: number }>;

const router: IRouter = Router();

// Multer: store uploaded files in memory (max 10MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf" || file.originalname.endsWith(".pdf")) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are supported for file upload"));
    }
  },
});

const EXTRACTION_SYSTEM_PROMPT = `You are a recruiting intelligence analyst. Analyze the provided text and extract structured recruiting insights.

Return a JSON object with these exact fields:
{
  "category": one of: "hook_pattern" | "candidate_behavior" | "market_signal" | "channel_insight" | "objection_pattern",
  "summary": "A concise 1-2 sentence summary of the key insight (max 200 chars)",
  "insights": {
    "keyFindings": ["finding1", "finding2"],
    "applicableTo": ["candidate_type or context where this applies"],
    "hookTypes": ["which hook types benefit from this insight, if relevant"],
    "channels": ["which channels this applies to, if relevant"],
    "confidence": "low|medium|high"
  }
}

Only return the JSON object, no markdown, no explanation.`;

export async function extractKnowledgeFromText(rawContent: string, source: string): Promise<{
  category: "hook_pattern" | "candidate_behavior" | "market_signal" | "channel_insight" | "objection_pattern" | "auto_learned";
  summary: string;
  insights: Record<string, unknown>;
}> {
  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    max_completion_tokens: 1024,
    messages: [
      { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
      { role: "user", content: `Source: ${source}\n\nContent:\n${rawContent.slice(0, 8000)}` },
    ],
    response_format: { type: "json_object" },
  });

  const content = completion.choices[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(content) as {
    category?: string;
    summary?: string;
    insights?: Record<string, unknown>;
  };

  const validCategories = ["hook_pattern", "candidate_behavior", "market_signal", "channel_insight", "objection_pattern", "auto_learned"];
  const category = (validCategories.includes(parsed.category ?? "") ? parsed.category : "hook_pattern") as "hook_pattern" | "candidate_behavior" | "market_signal" | "channel_insight" | "objection_pattern" | "auto_learned";

  return {
    category,
    summary: parsed.summary ?? "No summary available",
    insights: parsed.insights ?? {},
  };
}

async function ingestAndSave(
  req: Request,
  res: Response,
  rawContent: string,
  resolvedSource: string,
) {
  try {
    const extracted = await extractKnowledgeFromText(rawContent, resolvedSource);

    const [entry] = await db.insert(knowledgeEntriesTable).values({
      source: resolvedSource,
      category: extracted.category,
      rawContent: rawContent.slice(0, 20000),
      summary: extracted.summary,
      insights: extracted.insights,
    }).returning();

    res.status(201).json({
      id: entry!.id,
      source: entry!.source,
      category: entry!.category,
      summary: entry!.summary,
      insights: entry!.insights,
      createdAt: entry!.createdAt.toISOString(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err }, "knowledge extraction failed");
    res.status(500).json({ error: msg });
  }
}

// POST /api/knowledge — ingest text or PDF and extract structured insights
// Supports two modes:
//   1. JSON body: { content: string, source?: string }
//   2. Multipart: file field "pdf" (PDF) + optional "source" text field
router.post("/", (req: Request, res: Response) => {
  const contentType = req.headers["content-type"] ?? "";

  if (contentType.includes("multipart/form-data")) {
    // Handle PDF upload
    upload.single("pdf")(req, res, async (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({ error: uploadErr.message ?? "File upload error" });
        return;
      }

      const file = (req as Request & { file?: Express.Multer.File }).file;
      if (!file) {
        res.status(400).json({ error: "No PDF file uploaded (field name: pdf)" });
        return;
      }

      const source = (req.body as { source?: string }).source?.trim() || file.originalname || "pdf_upload";

      try {
        const pdfData = await pdfParse(file.buffer);
        const rawContent = pdfData.text?.trim();
        if (!rawContent) {
          res.status(400).json({ error: "Could not extract text from PDF" });
          return;
        }
        await ingestAndSave(req, res, rawContent, source);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        req.log.error({ err }, "pdf parsing failed");
        res.status(500).json({ error: `PDF parsing failed: ${msg}` });
      }
    });
  } else {
    // Handle JSON body text upload
    const body = req.body as { content?: string; source?: string };
    const { content, source } = body;

    if (!content || content.trim().length === 0) {
      res.status(400).json({ error: "content is required" });
      return;
    }

    const resolvedSource = source?.trim() || "manual_upload";
    ingestAndSave(req, res, content, resolvedSource).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      req.log.error({ err }, "knowledge ingestion failed");
      res.status(500).json({ error: msg });
    });
  }
});

// GET /api/knowledge — list all knowledge entries
router.get("/", async (_req, res) => {
  const entries = await db
    .select()
    .from(knowledgeEntriesTable)
    .orderBy(desc(knowledgeEntriesTable.createdAt));

  res.json(entries.map((e) => ({
    id: e.id,
    source: e.source,
    category: e.category,
    summary: e.summary,
    insights: e.insights,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  })));
});

// GET /api/knowledge/relevant — get top relevant entries for a given hook type or category
// Query params: hookType, channel, limit (default 5)
router.get("/relevant", async (req, res) => {
  const { hookType, channel, limit: limitStr } = req.query as { hookType?: string; channel?: string; limit?: string };
  const limit = Math.min(parseInt(limitStr ?? "5", 10) || 5, 20);

  const allEntries = await db
    .select()
    .from(knowledgeEntriesTable)
    .orderBy(desc(knowledgeEntriesTable.createdAt))
    .limit(100);

  // Score each entry by relevance
  const scored = allEntries.map((e) => {
    const insights = e.insights as Record<string, unknown>;
    const hookTypes = insights?.hookTypes as string[] | undefined;
    const channels = insights?.channels as string[] | undefined;
    let score = 0;
    if (hookType && hookTypes?.includes(hookType)) score += 3;
    if (channel && channels?.includes(channel)) score += 2;
    if (e.category === "hook_pattern") score += 1;
    if (e.category === "channel_insight") score += 1;
    if (e.category === "auto_learned") score += 0.5;
    return { entry: e, score };
  });

  const top = scored
    .filter(({ score }) => score > 0 || !hookType)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry: e }) => ({
      id: e.id,
      source: e.source,
      category: e.category,
      summary: e.summary,
      insights: e.insights,
      createdAt: e.createdAt.toISOString(),
    }));

  res.json(top);
});

export default router;
