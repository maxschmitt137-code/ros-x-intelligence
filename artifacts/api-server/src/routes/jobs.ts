import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  jobsTable,
  candidateJobMatchesTable,
  candidatesTable,
} from "@workspace/db/schema";
import { eq, desc, and } from "drizzle-orm";

const router: IRouter = Router();

// ─── Job Description Parser ────────────────────────────────────────────────

const TECH_KEYWORDS: Record<string, string[]> = {
  react: ["react", "reactjs", "react.js"],
  vue: ["vue", "vuejs", "vue.js"],
  angular: ["angular", "angularjs"],
  typescript: ["typescript", "ts"],
  javascript: ["javascript", "js", "node", "nodejs", "node.js"],
  python: ["python", "django", "flask", "fastapi"],
  rust: ["rust", "rustlang"],
  go: ["golang", "go lang"],
  java: ["java", "spring", "spring boot"],
  "c#": ["c#", ".net", "dotnet", "asp.net"],
  php: ["php", "laravel", "symfony"],
  ruby: ["ruby", "rails", "ruby on rails"],
  kubernetes: ["kubernetes", "k8s"],
  docker: ["docker", "container"],
  aws: ["aws", "amazon web services", "ec2", "s3", "lambda"],
  gcp: ["gcp", "google cloud", "gke"],
  azure: ["azure", "microsoft azure"],
  postgres: ["postgres", "postgresql"],
  mysql: ["mysql", "mariadb"],
  mongodb: ["mongodb", "mongo"],
  redis: ["redis"],
  graphql: ["graphql"],
  terraform: ["terraform", "iac", "infrastructure as code"],
  "ci/cd": ["ci/cd", "github actions", "gitlab ci", "jenkins", "circleci"],
  swift: ["swift", "ios", "swiftui"],
  kotlin: ["kotlin", "android"],
  flutter: ["flutter", "dart"],
};

const SENIORITY_KEYWORDS = {
  junior: ["junior", "jr.", "jr ", "graduate", "entry level", "0-2 year", "1-2 year"],
  mid: ["mid-level", "mid level", "intermediate", "2-4 year", "3-5 year"],
  senior: ["senior", "sr.", "sr ", "5+ year", "5-8 year", "7+ year", "lead developer", "lead engineer"],
  staff: ["staff engineer", "staff developer", "tech lead", "technical lead"],
  principal: ["principal", "architect", "distinguished", "10+ year"],
};

const URGENCY_POSITIVE = [
  "asap", "immediately", "urgent", "start asap", "immediate start",
  "ready to start", "must start", "looking to hire now", "hire now",
  "opening exists now", "critical hire", "backfill",
];

const REALISM_NEGATIVE = [
  "10+ years", "15+ years", "20+ years",
  "must have phd", "doctorate required",
  "10 technologies", "12 technologies",
  "expert in all",
];

function parseJobDescription(raw: string): {
  stackCore: string[];
  seniority: "junior" | "mid" | "senior" | "staff" | "principal";
  urgencyScore: number;
  realismScore: number;
  remoteType: "remote" | "hybrid" | "onsite";
} {
  const lower = raw.toLowerCase();

  // Extract stack
  const stackCore: string[] = [];
  for (const [tech, aliases] of Object.entries(TECH_KEYWORDS)) {
    if (aliases.some((kw) => lower.includes(kw))) {
      stackCore.push(tech);
    }
  }

  // Detect seniority (priority: principal > staff > senior > mid > junior)
  let seniority: "junior" | "mid" | "senior" | "staff" | "principal" = "mid";
  for (const [level, kws] of Object.entries(SENIORITY_KEYWORDS)) {
    if (kws.some((kw) => lower.includes(kw))) {
      seniority = level as typeof seniority;
    }
  }

  // Urgency score
  const urgencyHits = URGENCY_POSITIVE.filter((kw) => lower.includes(kw)).length;
  const urgencyScore = Math.min(0.3 + urgencyHits * 0.2, 1.0);

  // Realism score (start high, deduct per red flag)
  const realismNegHits = REALISM_NEGATIVE.filter((kw) => lower.includes(kw)).length;
  const realismScore = Math.max(0.1, 1.0 - realismNegHits * 0.2);

  // Remote type
  let remoteType: "remote" | "hybrid" | "onsite" = "hybrid";
  if (lower.includes("fully remote") || lower.includes("100% remote") || lower.includes("remote only")) {
    remoteType = "remote";
  } else if (lower.includes("on-site") || lower.includes("onsite") || lower.includes("in-office") || lower.includes("no remote")) {
    remoteType = "onsite";
  } else if (lower.includes("hybrid") || lower.includes("remote")) {
    remoteType = "remote";
  }

  return { stackCore, seniority, urgencyScore, realismScore, remoteType };
}

// ─── Match Engine ──────────────────────────────────────────────────────────

type MatchAction = "CONTACT NOW" | "WARM UP" | "PARK" | "NOT WORTH";

function computeMatchScores(
  job: typeof jobsTable.$inferSelect,
  candidate: typeof candidatesTable.$inferSelect
) {
  const whyMatch: string[] = [];
  const whyNot: string[] = [];

  // Stack Fit (0-1)
  const candidateStack = (candidate.stack ?? []).map((s) => s.toLowerCase());
  const jobStack = (job.stackCore ?? []).map((s) => s.toLowerCase());
  let stackFit = 0;
  if (jobStack.length > 0) {
    const matches = jobStack.filter((s) => candidateStack.includes(s));
    stackFit = matches.length / jobStack.length;
    if (stackFit >= 0.6) {
      whyMatch.push(`Matches ${matches.length}/${jobStack.length} required tech`);
    } else if (stackFit < 0.3) {
      whyNot.push(`Stack overlap only ${Math.round(stackFit * 100)}%`);
    }
  } else {
    stackFit = 0.5;
  }

  // Timing Fit (0-1) — based on candidate state
  const stateFit: Record<string, number> = {
    URGENT: 1.0,
    SWITCHING: 0.85,
    OPENING: 0.55,
    STABLE: 0.25,
  };
  const timingFit = stateFit[candidate.state] ?? 0.25;
  if (timingFit >= 0.8) {
    whyMatch.push(`${candidate.state} state — actively switching`);
  } else if (timingFit < 0.4) {
    whyNot.push(`Candidate is ${candidate.state} — low timing`);
  }

  // Seniority Fit (0-1)
  const seniorityMap: Record<string, number> = {
    junior: 1,
    mid: 2,
    senior: 3,
    staff: 4,
    principal: 5,
  };
  const jobLevel = seniorityMap[job.seniority] ?? 3;
  const candidateRole = (candidate.role ?? "").toLowerCase();
  let candidateLevel = 2;
  if (candidateRole.includes("principal") || candidateRole.includes("architect")) candidateLevel = 5;
  else if (candidateRole.includes("staff")) candidateLevel = 4;
  else if (candidateRole.includes("senior") || candidateRole.includes("sr.") || candidateRole.includes("lead")) candidateLevel = 3;
  else if (candidateRole.includes("junior") || candidateRole.includes("jr.")) candidateLevel = 1;
  else candidateLevel = 2;

  const levelDiff = Math.abs(jobLevel - candidateLevel);
  const seniorityFit = levelDiff === 0 ? 1.0 : levelDiff === 1 ? 0.7 : levelDiff === 2 ? 0.4 : 0.1;
  if (seniorityFit >= 0.9) {
    whyMatch.push(`Seniority match — ${job.seniority}`);
  } else if (seniorityFit < 0.4) {
    whyNot.push(`Seniority mismatch (${levelDiff} level${levelDiff > 1 ? "s" : ""} off)`);
  }

  // Location Fit (0-1)
  let locationFit = 0.5;
  if (job.remoteType === "remote") {
    locationFit = 0.95;
    whyMatch.push("Role is fully remote");
  } else {
    const candidateLoc = (candidate.location ?? "").toLowerCase();
    const jobLoc = (job.location ?? "").toLowerCase();
    if (jobLoc && candidateLoc) {
      const candidateParts = candidateLoc.split(/[,\/\s]+/);
      const jobParts = jobLoc.split(/[,\/\s]+/);
      const overlap = candidateParts.some((p) => jobParts.some((j) => j.includes(p) || p.includes(j)));
      locationFit = overlap ? 1.0 : job.remoteType === "hybrid" ? 0.6 : 0.2;
      if (!overlap && job.remoteType === "onsite") {
        whyNot.push("Location mismatch for onsite role");
      }
    }
  }

  // Reachability (0-1) — from contactability
  const reachability = candidate.contactability ?? 0.5;
  if (reachability < 0.3) {
    whyNot.push("Low contactability");
  } else if (reachability >= 0.7) {
    whyMatch.push("High contactability");
  }

  // Close Probability (0-1) — combined signal
  const closeProbability = Math.min(
    timingFit * 0.6 + reachability * 0.25 + (candidate.switchProbability ?? 0) * 0.15,
    1.0
  );

  // Placement Value (0-1) — salary signal from alphaScore
  const alphaScore = candidate.alphaScore ?? 0;
  const placementValue = Math.min(alphaScore * 1.2, 1.0);
  if (placementValue >= 0.7) {
    whyMatch.push("High-quality profile (alpha score)");
  }

  // Final score formula from spec
  const finalMatchScore =
    stackFit * 0.35 +
    timingFit * 0.25 +
    closeProbability * 0.25 +
    placementValue * 0.15;

  // Recommended Action
  let recommendedAction: MatchAction;
  if (finalMatchScore >= 0.7 && timingFit >= 0.8) {
    recommendedAction = "CONTACT NOW";
  } else if (finalMatchScore >= 0.5) {
    recommendedAction = "WARM UP";
  } else if (finalMatchScore >= 0.3) {
    recommendedAction = "PARK";
  } else {
    recommendedAction = "NOT WORTH";
  }

  // Estimated Fee (€ — assuming 20% of ~€80k mid base salary)
  const baseAnnual = 60000 + alphaScore * 60000;
  const estimatedFee = Math.round(baseAnnual * 0.2);

  // Expected Value
  const expectedValue = Math.round(estimatedFee * closeProbability * stackFit);

  // Outreach Hook
  const hooks = [];
  if (stackFit >= 0.6) hooks.push(`your ${(candidate.stack ?? []).slice(0, 2).join("/")} background`);
  if (timingFit >= 0.8) hooks.push("your current switch signals");
  if (job.urgencyScore >= 0.7) hooks.push("this urgent opening");
  const outreachHook =
    hooks.length > 0
      ? `Reference ${hooks.join(" and ")} — they're a strong fit for ${job.title} at ${job.company}.`
      : `This role at ${job.company} could be a good fit — reach out and probe timing.`;

  return {
    stackFit,
    timingFit,
    seniorityFit,
    locationFit,
    reachability,
    closeProbability,
    placementValue,
    finalMatchScore,
    whyMatch,
    whyNot,
    recommendedAction,
    outreachHook,
    estimatedFee,
    expectedValue,
  };
}

function computeRoleHealth(j: typeof jobsTable.$inferSelect): { flags: string[]; healthScore: number } {
  const flags: string[] = [];
  if (j.realismScore < 0.5) flags.push("spec too narrow");
  if (j.urgencyScore < 0.35) flags.push("no urgency signal");
  const daysOpen = Math.floor((Date.now() - new Date(j.createdAt).getTime()) / (1000 * 60 * 60 * 24));
  if (daysOpen > 30) flags.push(`stale — ${daysOpen}d open`);
  if (j.stackCore.length > 8) flags.push("overloaded stack");
  if (j.realismScore < 0.3) flags.push("salary likely below market");
  const healthScore = Math.max(0, 100 - flags.length * 20);
  return { flags, healthScore };
}

function jobToResponse(j: typeof jobsTable.$inferSelect) {
  const health = computeRoleHealth(j);
  return {
    id: j.id,
    title: j.title,
    company: j.company,
    location: j.location ?? null,
    remoteType: j.remoteType,
    rawDescription: j.rawDescription,
    stackCore: j.stackCore,
    seniority: j.seniority,
    urgencyScore: j.urgencyScore,
    realismScore: j.realismScore,
    roleHealthFlags: health.flags,
    roleHealthScore: health.healthScore,
    createdAt: j.createdAt.toISOString(),
    updatedAt: j.updatedAt.toISOString(),
  };
}

// ─── Routes ────────────────────────────────────────────────────────────────

router.get("/", async (_req, res) => {
  const jobs = await db.select().from(jobsTable).orderBy(desc(jobsTable.createdAt));
  res.json(jobs.map(jobToResponse));
});

router.post("/", async (req, res) => {
  const { title, company, location, remoteType, rawDescription } = req.body as {
    title?: unknown;
    company?: unknown;
    location?: unknown;
    remoteType?: unknown;
    rawDescription?: unknown;
  };

  if (!title || typeof title !== "string" || !title.trim()) {
    res.status(400).json({ error: "title is required" });
    return;
  }
  if (!company || typeof company !== "string" || !company.trim()) {
    res.status(400).json({ error: "company is required" });
    return;
  }
  if (!rawDescription || typeof rawDescription !== "string" || !rawDescription.trim()) {
    res.status(400).json({ error: "rawDescription is required" });
    return;
  }

  const parsed = parseJobDescription(rawDescription as string);
  const remoteTypeSafe =
    typeof remoteType === "string" && ["remote", "hybrid", "onsite"].includes(remoteType)
      ? (remoteType as "remote" | "hybrid" | "onsite")
      : parsed.remoteType;

  const [created] = await db
    .insert(jobsTable)
    .values({
      title: (title as string).trim(),
      company: (company as string).trim(),
      location: typeof location === "string" ? location.trim() || null : null,
      remoteType: remoteTypeSafe,
      rawDescription: rawDescription as string,
      stackCore: parsed.stackCore,
      seniority: parsed.seniority,
      urgencyScore: parsed.urgencyScore,
      realismScore: parsed.realismScore,
    })
    .returning();

  res.status(201).json(jobToResponse(created!));
});

router.get("/:id", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  const [job] = await db.select().from(jobsTable).where(eq(jobsTable.id, id));
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  res.json(jobToResponse(job));
});

router.post("/:id/match", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [job] = await db.select().from(jobsTable).where(eq(jobsTable.id, id));
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  const candidates = await db
    .select()
    .from(candidatesTable)
    .where(eq(candidatesTable.feedStatus, "active"));

  if (candidates.length === 0) {
    res.json([]);
    return;
  }

  // Compute scores for all active candidates
  const scored = candidates.map((candidate) => {
    const scores = computeMatchScores(job, candidate);
    return { candidate, scores };
  });

  // Sort by finalMatchScore descending
  scored.sort((a, b) => b.scores.finalMatchScore - a.scores.finalMatchScore);
  const top10 = scored.slice(0, 10);

  // Delete existing matches for this job
  await db
    .delete(candidateJobMatchesTable)
    .where(eq(candidateJobMatchesTable.jobId, id));

  // Insert new matches
  const inserted = await db
    .insert(candidateJobMatchesTable)
    .values(
      top10.map(({ candidate, scores }) => ({
        jobId: id,
        candidateId: candidate.id,
        stackFit: scores.stackFit,
        timingFit: scores.timingFit,
        seniorityFit: scores.seniorityFit,
        locationFit: scores.locationFit,
        reachability: scores.reachability,
        closeProbability: scores.closeProbability,
        placementValue: scores.placementValue,
        finalMatchScore: scores.finalMatchScore,
        whyMatch: scores.whyMatch,
        whyNot: scores.whyNot,
        recommendedAction: scores.recommendedAction as "CONTACT NOW" | "WARM UP" | "PARK" | "NOT WORTH",
        outreachHook: scores.outreachHook,
        estimatedFee: scores.estimatedFee,
        expectedValue: scores.expectedValue,
      }))
    )
    .returning();

  // Build response with candidate data embedded
  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const results = inserted.map((match) => {
    const c = candidateById.get(match.candidateId)!;
    return {
      matchId: match.id,
      candidateId: c.id,
      candidateName: c.fullName ?? c.username,
      candidateType: c.candidateType,
      state: c.state,
      location: c.location ?? null,
      stack: c.stack ?? [],
      stackFit: match.stackFit,
      timingFit: match.timingFit,
      seniorityFit: match.seniorityFit,
      locationFit: match.locationFit,
      reachability: match.reachability,
      closeProbability: match.closeProbability,
      placementValue: match.placementValue,
      finalMatchScore: match.finalMatchScore,
      whyMatch: match.whyMatch,
      whyNot: match.whyNot,
      recommendedAction: match.recommendedAction,
      outreachHook: match.outreachHook ?? null,
      estimatedFee: match.estimatedFee,
      expectedValue: match.expectedValue,
    };
  });

  res.json(results);
});

router.get("/:id/matches", async (req, res) => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const matches = await db
    .select()
    .from(candidateJobMatchesTable)
    .where(eq(candidateJobMatchesTable.jobId, id))
    .orderBy(desc(candidateJobMatchesTable.finalMatchScore));

  if (matches.length === 0) {
    res.json([]);
    return;
  }

  const candidateIds = matches.map((m) => m.candidateId);
  const candidates = await db
    .select()
    .from(candidatesTable)
    .where(
      candidateIds.length === 1
        ? eq(candidatesTable.id, candidateIds[0]!)
        : eq(candidatesTable.feedStatus, "active")
    );

  const candidateById = new Map(candidates.map((c) => [c.id, c]));

  const results = matches.map((match) => {
    const c = candidateById.get(match.candidateId);
    return {
      matchId: match.id,
      candidateId: match.candidateId,
      candidateName: c ? (c.fullName ?? c.username) : `Candidate #${match.candidateId}`,
      candidateType: c?.candidateType ?? null,
      state: c?.state ?? null,
      location: c?.location ?? null,
      stack: c?.stack ?? [],
      stackFit: match.stackFit,
      timingFit: match.timingFit,
      seniorityFit: match.seniorityFit,
      locationFit: match.locationFit,
      reachability: match.reachability,
      closeProbability: match.closeProbability,
      placementValue: match.placementValue,
      finalMatchScore: match.finalMatchScore,
      whyMatch: match.whyMatch,
      whyNot: match.whyNot,
      recommendedAction: match.recommendedAction,
      outreachHook: match.outreachHook ?? null,
      estimatedFee: match.estimatedFee,
      expectedValue: match.expectedValue,
    };
  });

  res.json(results);
});

export default router;
