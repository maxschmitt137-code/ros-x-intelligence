import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { outcomesTable } from "@workspace/db/schema";
import { desc } from "drizzle-orm";

const router: IRouter = Router();

router.get("/", async (_req, res) => {
  const outcomes = await db.select().from(outcomesTable).orderBy(desc(outcomesTable.createdAt));
  res.json(outcomes.map((o) => ({
    id: o.id,
    candidateId: o.candidateId,
    outcomeType: o.outcomeType,
    channel: o.channel ?? null,
    hookUsed: o.hookUsed ?? null,
    notes: o.notes ?? null,
    createdAt: o.createdAt.toISOString(),
  })));
});

export default router;
