import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { roleTemplatesTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

export async function autoSeedBuiltInTemplates(): Promise<void> {
  try {
    const existing = await db.select().from(roleTemplatesTable);
    const existingBuiltIn = existing.filter((t) => t.isBuiltIn === 1);
    if (existingBuiltIn.length >= BUILT_IN_TEMPLATES.length) return;
    const toInsert = BUILT_IN_TEMPLATES.filter(
      (t) => !existingBuiltIn.some((e) => e.name === t.name)
    ).map((t) => ({ ...t, isBuiltIn: 1 }));
    if (toInsert.length > 0) {
      await db.insert(roleTemplatesTable).values(toInsert);
    }
  } catch {
    // Non-fatal: seed failure should not prevent server startup
  }
}

const BUILT_IN_TEMPLATES = [
  {
    name: "Senior Fullstack PHP/TS DACH",
    mustHaveStack: ["PHP", "TypeScript"],
    niceToHaveStack: ["React", "Node.js", "PostgreSQL", "Docker", "Symfony", "Laravel"],
    rejectTerms: ["student", "bootcamp", "junior"],
    minQualificationScore: 62,
    preferredLocations: ["Germany", "Austria", "Switzerland", "Poland", "Portugal"],
    hookRecommendation: "trajectory",
    channelRecommendation: "Email",
    notes: "Freshcells-compatible profile. PHP+TS is the core ask. DACH or nearshore EU preferred. Look for mid-senior with 5+ years implicit experience.",
  },
  {
    name: "React/Node Mid-Level Remote EU",
    mustHaveStack: ["React", "Node.js"],
    niceToHaveStack: ["TypeScript", "GraphQL", "PostgreSQL", "AWS"],
    rejectTerms: ["student", "beginner", "learning react"],
    minQualificationScore: 55,
    preferredLocations: ["Europe", "Remote EU", "Germany", "Poland", "Spain", "Romania"],
    hookRecommendation: "soft_curiosity",
    channelRecommendation: "GitHub DM",
    notes: "Mid-level React/Node. Full remote. EU timezone a must. Look for active side projects or OSS contributions.",
  },
  {
    name: "Data Engineer dbt/Python",
    mustHaveStack: ["Python", "dbt"],
    niceToHaveStack: ["Airflow", "Spark", "BigQuery", "Snowflake", "PostgreSQL"],
    rejectTerms: ["student", "entry level", "aspiring"],
    minQualificationScore: 58,
    preferredLocations: ["Germany", "Netherlands", "Poland", "Remote EU"],
    hookRecommendation: "distribution_fix",
    channelRecommendation: "LinkedIn",
    notes: "Data engineering profile. dbt is non-negotiable. Python data stack. Strong preference for DACH or nearshore EU.",
  },
  {
    name: "ML Engineer Python/MLOps",
    mustHaveStack: ["Python"],
    niceToHaveStack: ["PyTorch", "TensorFlow", "Kubernetes", "Docker", "MLflow", "AWS SageMaker"],
    rejectTerms: ["student", "kaggle beginner", "no production experience"],
    minQualificationScore: 60,
    preferredLocations: ["Germany", "Remote EU", "Austria", "Switzerland"],
    hookRecommendation: "trajectory",
    channelRecommendation: "Email",
    notes: "ML engineer with production ML systems experience. MLOps tooling is a plus. Look for model deployment experience, not just notebooks.",
  },
  {
    name: "UX/UI B2B Designer",
    mustHaveStack: ["Figma"],
    niceToHaveStack: ["React", "CSS", "Storybook", "Design Systems", "Framer"],
    rejectTerms: ["student", "bootcamp graduate", "no portfolio"],
    minQualificationScore: 45,
    preferredLocations: ["Germany", "Remote EU", "Poland", "Portugal", "Spain"],
    hookRecommendation: "direct_job_pitch",
    channelRecommendation: "Dribbble",
    notes: "B2B SaaS UX/UI designer. Must have a portfolio with enterprise product work. Figma-native. Design system experience valued.",
  },
];

router.get("/", async (_req, res) => {
  const templates = await db.select().from(roleTemplatesTable).orderBy(roleTemplatesTable.createdAt);
  res.json(templates.map(formatTemplate));
});

router.get("/:id", async (req, res) => {
  const id = parseInt(req.params["id"] ?? "0", 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [template] = await db.select().from(roleTemplatesTable).where(eq(roleTemplatesTable.id, id));
  if (!template) { res.status(404).json({ error: "Not found" }); return; }
  res.json(formatTemplate(template));
});

router.post("/seed", async (_req, res) => {
  const existing = await db.select().from(roleTemplatesTable);
  const existingBuiltIn = existing.filter((t) => t.isBuiltIn === 1);
  if (existingBuiltIn.length >= BUILT_IN_TEMPLATES.length) {
    res.json({ seeded: 0, message: "Already seeded" });
    return;
  }
  const toInsert = BUILT_IN_TEMPLATES.filter(
    (t) => !existingBuiltIn.some((e) => e.name === t.name)
  ).map((t) => ({ ...t, isBuiltIn: 1 }));
  const inserted = await db.insert(roleTemplatesTable).values(toInsert).returning();
  res.json({ seeded: inserted.length, templates: inserted.map(formatTemplate) });
});

router.post("/", async (req, res) => {
  const { name, mustHaveStack, niceToHaveStack, rejectTerms, minQualificationScore, preferredLocations, hookRecommendation, channelRecommendation, notes } = req.body as {
    name: string;
    mustHaveStack?: string[];
    niceToHaveStack?: string[];
    rejectTerms?: string[];
    minQualificationScore?: number;
    preferredLocations?: string[];
    hookRecommendation?: string;
    channelRecommendation?: string;
    notes?: string;
  };
  if (!name) { res.status(400).json({ error: "name required" }); return; }
  const [template] = await db.insert(roleTemplatesTable).values({
    name,
    mustHaveStack: mustHaveStack ?? [],
    niceToHaveStack: niceToHaveStack ?? [],
    rejectTerms: rejectTerms ?? [],
    minQualificationScore: minQualificationScore ?? 50,
    preferredLocations: preferredLocations ?? [],
    hookRecommendation: hookRecommendation ?? null,
    channelRecommendation: channelRecommendation ?? null,
    notes: notes ?? null,
    isBuiltIn: 0,
  }).returning();
  res.status(201).json(formatTemplate(template!));
});

router.patch("/:id", async (req, res) => {
  const id = parseInt(req.params["id"] ?? "0", 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const { name, mustHaveStack, niceToHaveStack, rejectTerms, minQualificationScore, preferredLocations, hookRecommendation, channelRecommendation, notes } = req.body as Partial<{
    name: string;
    mustHaveStack: string[];
    niceToHaveStack: string[];
    rejectTerms: string[];
    minQualificationScore: number;
    preferredLocations: string[];
    hookRecommendation: string;
    channelRecommendation: string;
    notes: string;
  }>;
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (name !== undefined) updates["name"] = name;
  if (mustHaveStack !== undefined) updates["mustHaveStack"] = mustHaveStack;
  if (niceToHaveStack !== undefined) updates["niceToHaveStack"] = niceToHaveStack;
  if (rejectTerms !== undefined) updates["rejectTerms"] = rejectTerms;
  if (minQualificationScore !== undefined) updates["minQualificationScore"] = minQualificationScore;
  if (preferredLocations !== undefined) updates["preferredLocations"] = preferredLocations;
  if (hookRecommendation !== undefined) updates["hookRecommendation"] = hookRecommendation;
  if (channelRecommendation !== undefined) updates["channelRecommendation"] = channelRecommendation;
  if (notes !== undefined) updates["notes"] = notes;
  const [updated] = await db.update(roleTemplatesTable).set(updates).where(eq(roleTemplatesTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json(formatTemplate(updated));
});

router.delete("/:id", async (req, res) => {
  const id = parseInt(req.params["id"] ?? "0", 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [deleted] = await db.delete(roleTemplatesTable).where(eq(roleTemplatesTable.id, id)).returning();
  if (!deleted) { res.status(404).json({ error: "Not found" }); return; }
  res.status(204).send();
});

function formatTemplate(t: typeof roleTemplatesTable.$inferSelect) {
  return {
    id: t.id,
    name: t.name,
    mustHaveStack: t.mustHaveStack,
    niceToHaveStack: t.niceToHaveStack,
    rejectTerms: t.rejectTerms,
    minQualificationScore: t.minQualificationScore,
    preferredLocations: t.preferredLocations,
    hookRecommendation: t.hookRecommendation ?? null,
    channelRecommendation: t.channelRecommendation ?? null,
    notes: t.notes ?? null,
    isBuiltIn: t.isBuiltIn === 1,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export default router;
