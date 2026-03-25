import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

const GITHUB_TOKEN = process.env["GITHUB_TOKEN"];
const GITHUB_API = "https://api.github.com";

const SEARCH_BUCKETS: Record<string, { label: string; description: string; queries: string[] }> = {
  underutilized_freelancers: {
    label: "Underutilized Freelancers",
    description: "Freelancers with good stack, low visibility, open signal in bio",
    queries: [
      "freelance developer in:bio location:germany type:user repos:>5 followers:<80",
      "freelance fullstack in:bio location:germany language:typescript repos:>8 followers:<100",
      "contractor in:bio location:germany language:php repos:>5 followers:<80",
      "available for hire in:bio location:germany language:javascript repos:>5",
      "consulting in:bio location:poland language:typescript repos:>6 followers:<90",
      "independent in:bio location:portugal language:javascript repos:>6 followers:<90",
    ],
  },
  active_hunters: {
    label: "Active Hunters",
    description: "Openly looking — fast response rate, direct outreach works",
    queries: [
      '"open to work" in:bio language:typescript type:user',
      '"looking for opportunities" in:bio language:python type:user',
      '"available for work" in:bio language:javascript type:user',
      '"open to opportunities" in:bio location:europe type:user',
      '"seeking" in:bio developer location:germany type:user',
      '"remote work" in:bio language:typescript repos:>5',
    ],
  },
  silent_high_performers: {
    label: "Silent High Performers",
    description: "Many repos, low followers — substance over visibility",
    queries: [
      "location:germany language:typescript repos:>20 followers:5..80",
      "location:germany language:php repos:>15 followers:3..60",
      "location:germany language:python repos:>20 followers:5..100",
      "location:poland language:typescript repos:>25 followers:5..80",
      "location:portugal language:javascript repos:>18 followers:5..70",
      "location:spain language:python repos:>20 followers:5..90",
    ],
  },
  dach_senior_fit: {
    label: "Senior DACH / Nearshore Fit",
    description: "PHP / TS / Node — freshcells-compatible stack in DACH & nearshore",
    queries: [
      "location:germany language:php repos:>10 followers:<150",
      "location:germany language:typescript repos:>12 followers:<150",
      "location:germany language:javascript repos:>15 followers:<150",
      "location:poland language:php repos:>8 followers:<100",
      "location:poland language:typescript repos:>10 followers:<120",
      "location:portugal language:typescript repos:>10 followers:<120",
    ],
  },
  repo_discovery: {
    label: "Repo Discovery",
    description: "Find strong builders via their active repos — pull the owner as candidate",
    queries: [
      "language:typescript stars:5..80 pushed:>=2025-01-01 topic:react fork:false archived:false",
      "language:php stars:3..60 pushed:>=2025-01-01 fork:false archived:false",
      "language:javascript stars:5..100 pushed:>=2025-01-01 topic:nodejs fork:false",
      "language:python stars:5..100 pushed:>=2025-01-01 topic:mlops fork:false",
      "language:go stars:3..80 pushed:>=2025-01-01 topic:kubernetes fork:false",
    ],
  },
};

function computeOutreachPriority(alpha: number, sw: number, contact: number): number {
  return Math.round(Math.min((alpha * 0.45) + (sw * 0.35) + (contact * 0.20), 1.0) * 1000) / 1000;
}

function computePlacementEnergy(alpha: number, sw: number, contact: number, state: string): number {
  const stateMultiplier = state === "URGENT" ? 1.0 : state === "SWITCHING" ? 0.85 : state === "OPENING" ? 0.6 : 0.3;
  return Math.min(Math.round((alpha * 0.4 + sw * 0.4 + contact * 0.2) * stateMultiplier * 100), 100);
}

function scoreBio(bio: string | null): { switchProbability: number; state: string; switchReason: string; hookType: string } {
  const text = (bio ?? "").toLowerCase();
  const openSignals = ["open to work", "looking for", "available for", "seeking", "open to opportunities", "hire me", "available", "job hunt"];
  const freelanceSignals = ["freelance", "contractor", "consulting", "independent", "self-employed", "available for hire"];
  const switchSignals = ["previously", "ex-", "former", "left", "moved on", "new chapter"];
  const upskillSignals = ["learning", "studying", "transitioning", "switching to", "building with ai", "exploring"];

  let sw = 0.25;
  let hookType = "soft_curiosity";
  let switchReason = "";
  const reasons: string[] = [];

  for (const s of openSignals) {
    if (text.includes(s)) { sw = Math.max(sw, 0.85); hookType = "direct_job_pitch"; reasons.push("Open signal in bio"); break; }
  }
  for (const s of freelanceSignals) {
    if (text.includes(s)) { sw = Math.max(sw, 0.72); hookType = "distribution_fix"; reasons.push("Freelance signal"); break; }
  }
  for (const s of switchSignals) {
    if (text.includes(s)) { sw = Math.max(sw, 0.65); hookType = "trajectory"; reasons.push("Career transition signal"); break; }
  }
  for (const s of upskillSignals) {
    if (text.includes(s)) { sw = Math.max(sw, 0.58); hookType = "trajectory"; reasons.push("Upskilling signal"); break; }
  }

  switchReason = reasons.join(", ") || "No explicit signal";

  let state = "STABLE";
  if (sw >= 0.80) state = "SWITCHING";
  else if (sw >= 0.60) state = "OPENING";
  else if (sw >= 0.45) state = "OPENING";

  return { switchProbability: sw, state, switchReason, hookType };
}

function scoreProfile(user: GitHubUser, bucket: string): {
  alphaScore: number;
  switchProbability: number;
  contactability: number;
  state: string;
  candidateType: string;
  hookType: string;
  bestChannel: string;
  switchReason: string;
} {
  const repos = user.public_repos ?? 0;
  const followers = user.followers ?? 0;
  const bio = user.bio ?? "";

  // Alpha score: repos (log-scaled) + follower signal
  const repoScore = Math.min(Math.log10(Math.max(repos, 1)) / Math.log10(50), 1.0);
  const followerScore = followers > 0 ? Math.min(followers / 200, 1.0) : 0.1;
  const alphaScore = Math.round((repoScore * 0.7 + followerScore * 0.3) * 100) / 100;

  // Switch probability from bio analysis
  const { switchProbability, state, switchReason, hookType } = scoreBio(bio);

  // Contactability: email > website > nothing
  let contactability = 0.25;
  if (user.email) contactability = 0.85;
  else if (user.blog) contactability = 0.60;
  else if (user.twitter_username) contactability = 0.45;

  // Best channel
  let bestChannel = "GitHub DM";
  if (user.email) bestChannel = "Email";
  else if (user.twitter_username) bestChannel = "Twitter/X";

  // Candidate type from bucket
  const bucketTypeMap: Record<string, string> = {
    underutilized_freelancers: "Freelance Contractor",
    active_hunters: "Active Hunter",
    silent_high_performers: "Dark Talent",
    dach_senior_fit: "Passive Builder",
    repo_discovery: "Dark Talent",
  };
  const candidateType = bucketTypeMap[bucket] ?? "Passive Builder";

  return { alphaScore, switchProbability, contactability, state, candidateType, hookType, bestChannel, switchReason };
}

interface GitHubUser {
  login: string;
  id: number;
  avatar_url: string;
  html_url: string;
  name: string | null;
  company: string | null;
  blog: string | null;
  location: string | null;
  email: string | null;
  bio: string | null;
  twitter_username: string | null;
  public_repos: number;
  followers: number;
  following: number;
  created_at: string;
}

async function fetchGitHubUser(login: string): Promise<GitHubUser | null> {
  const res = await fetch(`${GITHUB_API}/users/${login}`, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!res.ok) return null;
  return res.json() as Promise<GitHubUser>;
}

async function searchGitHubUsers(query: string, perPage: number = 10): Promise<{ login: string; avatar_url: string }[]> {
  const url = `${GITHUB_API}/search/users?q=${encodeURIComponent(query)}&per_page=${perPage}&sort=joined&order=desc`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API error ${res.status}: ${text}`);
  }
  const data = await res.json() as { items: { login: string; avatar_url: string }[] };
  return data.items ?? [];
}

async function searchGitHubRepos(query: string, perPage: number = 10): Promise<string[]> {
  const url = `${GITHUB_API}/search/repositories?q=${encodeURIComponent(query)}&per_page=${perPage}&sort=updated`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API error ${res.status}: ${text}`);
  }
  const data = await res.json() as { items: { owner: { login: string } }[] };
  return [...new Set((data.items ?? []).map((r) => r.owner.login))];
}

// GET /api/github-search/buckets — list available buckets
router.get("/buckets", (_req, res) => {
  const buckets = Object.entries(SEARCH_BUCKETS).map(([key, val]) => ({
    key,
    label: val.label,
    description: val.description,
    queryCount: val.queries.length,
  }));
  res.json(buckets);
});

// POST /api/github-search/run — run a search and return candidates (preview, not saved)
router.post("/run", async (req, res) => {
  if (!GITHUB_TOKEN) {
    res.status(400).json({ error: "GITHUB_TOKEN not configured" });
    return;
  }

  const { bucket, queryIndex, customQuery, perPage = 8 } = req.body as {
    bucket?: string;
    queryIndex?: number;
    customQuery?: string;
    perPage?: number;
  };

  let query = customQuery;
  let isRepoSearch = false;

  if (!query && bucket) {
    const b = SEARCH_BUCKETS[bucket];
    if (!b) {
      res.status(400).json({ error: "Unknown bucket" });
      return;
    }
    const idx = queryIndex ?? 0;
    query = b.queries[idx];
    isRepoSearch = bucket === "repo_discovery";
  }

  if (!query) {
    res.status(400).json({ error: "No query provided" });
    return;
  }

  try {
    let logins: string[] = [];
    if (isRepoSearch) {
      logins = await searchGitHubRepos(query, perPage);
    } else {
      const users = await searchGitHubUsers(query, perPage);
      logins = users.map((u) => u.login);
    }

    const results = [];
    for (const login of logins.slice(0, perPage)) {
      const user = await fetchGitHubUser(login);
      if (!user) continue;

      const scores = scoreProfile(user, bucket ?? "dach_senior_fit");
      const outreachPriority = computeOutreachPriority(scores.alphaScore, scores.switchProbability, scores.contactability);
      const placementEnergy = computePlacementEnergy(scores.alphaScore, scores.switchProbability, scores.contactability, scores.state);

      // Check if already in DB
      const existing = await db.select().from(candidatesTable).where(eq(candidatesTable.username, user.login));

      results.push({
        username: user.login,
        fullName: user.name,
        location: user.location,
        profileUrl: user.html_url,
        avatarUrl: user.avatar_url,
        role: null,
        stack: [],
        bio: user.bio,
        publicRepos: user.public_repos,
        followers: user.followers,
        email: user.email,
        blog: user.blog,
        ...scores,
        outreachPriority,
        placementEnergy,
        alreadyImported: existing.length > 0,
      });
    }

    results.sort((a, b) => b.outreachPriority - a.outreachPriority);
    res.json({ query, results });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

// POST /api/github-search/import — import a specific GitHub user as candidate
router.post("/import", async (req, res) => {
  if (!GITHUB_TOKEN) {
    res.status(400).json({ error: "GITHUB_TOKEN not configured" });
    return;
  }

  const { username, bucket, role, stack } = req.body as {
    username: string;
    bucket?: string;
    role?: string;
    stack?: string[];
  };

  if (!username) {
    res.status(400).json({ error: "username required" });
    return;
  }

  const existing = await db.select().from(candidatesTable).where(eq(candidatesTable.username, username));
  if (existing.length > 0) {
    res.status(409).json({ error: "Candidate already imported", candidate: existing[0] });
    return;
  }

  const user = await fetchGitHubUser(username);
  if (!user) {
    res.status(404).json({ error: "GitHub user not found" });
    return;
  }

  const scores = scoreProfile(user, bucket ?? "dach_senior_fit");
  const outreachPriority = computeOutreachPriority(scores.alphaScore, scores.switchProbability, scores.contactability);
  const placementEnergy = computePlacementEnergy(scores.alphaScore, scores.switchProbability, scores.contactability, scores.state);

  const [created] = await db.insert(candidatesTable).values({
    username: user.login,
    fullName: user.name ?? null,
    location: user.location ?? null,
    profileUrl: user.html_url,
    avatarUrl: user.avatar_url,
    role: role ?? null,
    stack: stack ?? [],
    candidateType: scores.candidateType as typeof candidatesTable.$inferInsert["candidateType"],
    state: scores.state as typeof candidatesTable.$inferInsert["state"],
    alphaScore: scores.alphaScore,
    switchProbability: scores.switchProbability,
    contactability: scores.contactability,
    outreachPriority,
    placementEnergy,
    hookType: scores.hookType,
    bestChannel: scores.bestChannel,
    switchReason: scores.switchReason,
    notes: user.bio ?? null,
  }).returning();

  res.status(201).json({
    id: created!.id,
    username: created!.username,
    outreachPriority: created!.outreachPriority,
    placementEnergy: created!.placementEnergy,
    state: created!.state,
  });
});

export default router;
