import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { outcomesTable, candidatesTable } from "@workspace/db/schema";
import { desc, eq } from "drizzle-orm";
import { autoLearnFromOutcome } from "./knowledge.js";

const router: IRouter = Router();

router.get("/", async (_req, res) => {
  const outcomes = await db.select().from(outcomesTable).orderBy(desc(outcomesTable.createdAt));
  res.json(outcomes.map(formatOutcome));
});

router.post("/:candidateId", async (req, res) => {
  const candidateId = parseInt(req.params["candidateId"] ?? "0", 10);
  if (isNaN(candidateId)) { res.status(400).json({ error: "Invalid candidateId" }); return; }
  const { outcomeType, channel, hookUsed, notes, querySource, roleTemplateId, decisionSource } = req.body as {
    outcomeType: string;
    channel?: string;
    hookUsed?: string;
    notes?: string;
    querySource?: string;
    roleTemplateId?: number;
    decisionSource?: "system_default" | "template_override" | "operator_override";
  };
  if (!outcomeType) { res.status(400).json({ error: "outcomeType required" }); return; }

  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, candidateId));

  const resolvedRoleTemplateId = roleTemplateId ?? candidate?.importedWithRoleTemplateId ?? null;

  const inferredDecisionSource: "system_default" | "template_override" =
    resolvedRoleTemplateId ? "template_override" : "system_default";

  const resolvedDecisionSource = decisionSource ?? inferredDecisionSource;

  const [outcome] = await db.insert(outcomesTable).values({
    candidateId,
    outcomeType: outcomeType as typeof outcomesTable.$inferInsert["outcomeType"],
    channel: channel ?? null,
    hookUsed: hookUsed ?? null,
    notes: notes ?? null,
    querySource: querySource ?? null,
    roleTemplateId: resolvedRoleTemplateId,
    decisionSource: resolvedDecisionSource,
    templateScoreDelta: candidate?.templateScoreDelta ?? null,
  }).returning();

  autoLearnFromOutcome({
    candidateId,
    outcomeType,
    channel: channel ?? null,
    hookUsed: hookUsed ?? null,
    candidatePhase: candidate?.state ?? undefined,
    sourceTier: outcomeType === "placed" ? "tier_1" : "tier_2",
  }).catch(() => {});

  res.status(201).json(formatOutcome(outcome!));
});

function formatOutcome(o: typeof outcomesTable.$inferSelect) {
  return {
    id: o.id,
    candidateId: o.candidateId,
    outcomeType: o.outcomeType,
    channel: o.channel ?? null,
    hookUsed: o.hookUsed ?? null,
    notes: o.notes ?? null,
    querySource: o.querySource ?? null,
    roleTemplateId: o.roleTemplateId ?? null,
    decisionSource: o.decisionSource ?? null,
    templateScoreDelta: o.templateScoreDelta ?? null,
    createdAt: o.createdAt.toISOString(),
  };
}

export default router;
