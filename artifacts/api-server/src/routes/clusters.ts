import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable, talentClustersTable } from "@workspace/db/schema";
import { eq, desc, sql } from "drizzle-orm";

const router: IRouter = Router();

function findOverlap(arrA: string[], arrB: string[]): string[] {
  const setB = new Set(arrB.map(s => s.toLowerCase()));
  return arrA.filter(s => setB.has(s.toLowerCase()));
}

router.post("/rebuild", async (_req, res) => {
  const candidates = await db.select().from(candidatesTable).where(
    sql`${candidatesTable.feedStatus} IN ('active', 'staged')`
  );

  await db.delete(talentClustersTable);

  const clustersMap = new Map<string, { label: string; sharedTech: string[]; memberIds: number[] }>();

  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i]!;
    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j]!;

      const stackA = a.stack ?? [];
      const stackB = b.stack ?? [];
      const langA = a.repoLanguages ?? [];
      const langB = b.repoLanguages ?? [];

      const sharedStack = findOverlap(stackA, stackB);
      const sharedLang = findOverlap(langA, langB);
      const sharedTech = [...new Set([...sharedStack, ...sharedLang])];

      if (sharedTech.length >= 2) {
        const key = sharedTech.slice(0, 3).sort().join("+");
        const existing = clustersMap.get(key);
        if (existing) {
          if (!existing.memberIds.includes(a.id)) existing.memberIds.push(a.id);
          if (!existing.memberIds.includes(b.id)) existing.memberIds.push(b.id);
        } else {
          clustersMap.set(key, {
            label: sharedTech.slice(0, 3).join(" + "),
            sharedTech,
            memberIds: [a.id, b.id],
          });
        }
      }
    }
  }

  const clusters = Array.from(clustersMap.values()).filter(c => c.memberIds.length >= 2);
  if (clusters.length > 0) {
    await db.insert(talentClustersTable).values(clusters.map(c => ({
      label: c.label,
      sharedTech: c.sharedTech,
      memberIds: c.memberIds,
    })));
  }

  const clusterRows = await db.select().from(talentClustersTable);
  for (const cluster of clusterRows) {
    for (const memberId of cluster.memberIds) {
      const candidate = await db.select({ clusterIds: candidatesTable.clusterIds })
        .from(candidatesTable).where(eq(candidatesTable.id, memberId)).limit(1);
      const existing = candidate[0]?.clusterIds ?? [];
      const clusterIdStr = String(cluster.id);
      if (!existing.includes(clusterIdStr)) {
        await db.update(candidatesTable)
          .set({ clusterIds: [...existing, clusterIdStr] })
          .where(eq(candidatesTable.id, memberId));
      }
    }
  }

  res.json({ clustersBuilt: clusters.length, candidatesTagged: candidates.length });
});

router.get("/candidate/:candidateId", async (req, res) => {
  const candidateId = parseInt(req.params.candidateId ?? "");
  if (isNaN(candidateId)) {
    res.status(400).json({ error: "Invalid candidate ID" });
    return;
  }

  const [candidate] = await db.select().from(candidatesTable).where(eq(candidatesTable.id, candidateId));
  if (!candidate) {
    res.status(404).json({ error: "Candidate not found" });
    return;
  }

  const clusterIdStrs = candidate.clusterIds ?? [];
  if (clusterIdStrs.length === 0) {
    res.json({ clusters: [], connectedCandidates: [] });
    return;
  }

  const allClusters = await db.select().from(talentClustersTable);
  const relevantClusters = allClusters.filter(c => clusterIdStrs.includes(String(c.id)));

  const connectedIds = new Set<number>();
  for (const cluster of relevantClusters) {
    for (const mid of cluster.memberIds) {
      if (mid !== candidateId) connectedIds.add(mid);
    }
  }

  const connectedArr = Array.from(connectedIds).slice(0, 10);
  const connectedCandidates = connectedArr.length > 0
    ? await Promise.all(connectedArr.map(async (cid) => {
        const [c] = await db.select({
          id: candidatesTable.id,
          username: candidatesTable.username,
          fullName: candidatesTable.fullName,
          role: candidatesTable.role,
          avatarUrl: candidatesTable.avatarUrl,
          stack: candidatesTable.stack,
          candidateType: candidatesTable.candidateType,
          phase: candidatesTable.phase,
        }).from(candidatesTable).where(eq(candidatesTable.id, cid));
        return c ?? null;
      }))
    : [];

  const connected = connectedCandidates.filter(Boolean).slice(0, 3);

  const clusterDetails = relevantClusters.map(c => ({
    id: c.id,
    label: c.label,
    sharedTech: c.sharedTech,
    memberCount: c.memberIds.length,
    relationship: "same ecosystem",
  }));

  const connectedWithRelationship = connected.map(c => {
    if (!c) return null;
    const sharedCluster = relevantClusters.find(cl => cl.memberIds.includes(c.id));
    const sharedTech = sharedCluster?.sharedTech ?? [];
    let relationship = "same ecosystem";
    if (sharedTech.length >= 3) relationship = "mutual contributor";
    else if (sharedTech.length === 1) relationship = "shared tech";
    return { ...c, relationship };
  }).filter(Boolean);

  res.json({
    clusters: clusterDetails,
    connectedCandidates: connectedWithRelationship,
  });
});

router.get("/", async (_req, res) => {
  const clusters = await db.select().from(talentClustersTable).orderBy(desc(talentClustersTable.updatedAt));
  res.json(clusters.map(c => ({
    id: c.id,
    label: c.label,
    sharedTech: c.sharedTech,
    memberCount: c.memberIds.length,
    memberIds: c.memberIds,
    createdAt: c.createdAt.toISOString(),
  })));
});

export default router;
