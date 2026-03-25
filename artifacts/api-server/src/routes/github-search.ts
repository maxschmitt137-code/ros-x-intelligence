import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable, roleTemplatesTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

const GITHUB_TOKEN = process.env["GITHUB_TOKEN"];
const GITHUB_API = "https://api.github.com";

// Search buckets

const SEARCH_BUCKETS: Record<string, { label: string; description: string; queries: string[] }> = {
  underutilized_freelancers: {
    label: "Underutilized Freelancers",
    description: "Freelancers with good stack, low visibility, open signal in bio",
    queries: [
      "freelance developer in:bio location:germany type:user repos:>8 followers:5..100",
      "freelance fullstack in:bio location:germany language:typescript repos:>8 followers:5..120",
      "contractor in:bio location:germany language:php repos:>8 followers:5..100",
      "available for hire in:bio location:germany language:javascript repos:>8 followers:>5",
      "consulting in:bio location:poland language:typescript repos:>8 followers:5..90",
      "independent in:bio location:portugal language:javascript repos:>8 followers:5..90",
    ],
  },
  active_hunters: {
    label: "Active Hunters",
    description: "Openly looking — fast response rate, direct outreach works",
    queries: [
      '"open to work" in:bio language:typescript type:user repos:>5 followers:>5',
      '"looking for opportunities" in:bio language:python type:user repos:>5 followers:>5',
      '"available for work" in:bio language:javascript type:user repos:>5 followers:>5',
      '"open to opportunities" in:bio location:europe type:user repos:>5 followers:>5',
      '"seeking" in:bio developer location:germany type:user repos:>5 followers:>5',
      '"remote work" in:bio language:typescript repos:>8 followers:>5',
    ],
  },
  silent_high_performers: {
    label: "Silent High Performers",
    description: "Many repos, low followers — substance over visibility",
    queries: [
      "location:germany language:typescript repos:>20 followers:5..80",
      "location:germany language:php repos:>20 followers:5..60",
      "location:germany language:python repos:>20 followers:5..100",
      "location:poland language:typescript repos:>25 followers:5..80",
      "location:portugal language:javascript repos:>20 followers:5..70",
      "location:spain language:python repos:>20 followers:5..90",
    ],
  },
  dach_senior_fit: {
    label: "Senior DACH / Nearshore Fit",
    description: "PHP / TS / Node — freshcells-compatible stack in DACH & nearshore",
    queries: [
      "location:germany language:php repos:>10 followers:5..150",
      "location:germany language:typescript repos:>12 followers:5..150",
      "location:germany language:javascript repos:>15 followers:5..150",
      "location:poland language:php repos:>8 followers:5..100",
      "location:poland language:typescript repos:>10 followers:5..120",
      "location:portugal language:typescript repos:>10 followers:5..120",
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

// Types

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

interface GitHubRepo {
  name: string;
  fork: boolean;
  stargazers_count: number;
  pushed_at: string;
  language: string | null;
  description: string | null;
  owner: { login: string };
  topics?: string[];
}

// Hard rejection filters

const REJECTION_BIO_SIGNALS = [
  "student", "beginner", "learner", "aspiring", "bootcamp", "fresher",
  "newbie", "learning to code", "junior developer looking", "first job",
  "entry level", "no experience", "self-taught beginner",
];

function hardRejectCheck(user: GitHubUser): { rejected: boolean; reason: string } {
  if ((user.public_repos ?? 0) < 3) {
    return { rejected: true, reason: `Too few public repos (${user.public_repos ?? 0} < 3)` };
  }
  if (!user.bio || user.bio.trim().length < 5) {
    return { rejected: true, reason: "No bio — insufficient qualification data" };
  }
  const bioLower = user.bio.toLowerCase();
  for (const signal of REJECTION_BIO_SIGNALS) {
    if (bioLower.includes(signal)) {
      return { rejected: true, reason: `Bio contains disqualifying signal: "${signal}"` };
    }
  }
  return { rejected: false, reason: "" };
}

// Tutorial / low-quality repo detection

const TUTORIAL_NAMES = [
  "todo", "todo-app", "todoapp", "netflix-clone", "netflix_clone",
  "weather-app", "weather_app", "calculator", "bootcamp", "clone",
  "tutorial", "course", "udemy", "practice", "test-project", "hello-world",
  "my-first", "learning", "demo", "sample", "example-project",
];

function isTutorialRepo(repoName: string, description: string | null): boolean {
  const name = repoName.toLowerCase();
  const desc = (description ?? "").toLowerCase();
  for (const t of TUTORIAL_NAMES) {
    if (name.includes(t)) return true;
  }
  if (desc.includes("following along") || desc.includes("tutorial") || desc.includes("course project")) return true;
  return false;
}

// Red flag engine

interface RedFlagResult {
  redFlagCount: number;
  redFlags: string[];
}

function computeRedFlags(user: GitHubUser, repos: GitHubRepo[]): RedFlagResult {
  const flags: string[] = [];

  if (repos.length > 0) {
    const forkCount = repos.filter((r) => r.fork).length;
    const forkRatio = forkCount / repos.length;
    if (forkRatio > 0.8) flags.push(`High fork ratio (${Math.round(forkRatio * 100)}% forks)`);

    const tutorialCount = repos.filter((r) => isTutorialRepo(r.name, r.description)).length;
    if (tutorialCount >= 3) flags.push(`${tutorialCount} tutorial/clone repos detected`);

    const totalStars = repos.reduce((s, r) => s + (r.stargazers_count ?? 0), 0);
    if (totalStars === 0 && repos.length >= 5) flags.push("Zero stars across all repos");

    const sixMonthsAgo = Date.now() - 180 * 24 * 60 * 60 * 1000;
    const hasRecentActivity = repos.some((r) => r.pushed_at && new Date(r.pushed_at).getTime() > sixMonthsAgo);
    if (!hasRecentActivity) flags.push("No activity in 180+ days");
  }

  const bioLower = (user.bio ?? "").toLowerCase();
  if (bioLower.includes("not open to work") || bioLower.includes("not available") || bioLower.includes("not looking")) {
    flags.push("Bio explicitly states not available");
  }

  return { redFlagCount: flags.length, redFlags: flags };
}

// Bio scoring

function scoreBio(bio: string | null): {
  switchProbability: number;
  state: string;
  switchReason: string;
  hookType: string;
  positiveSignals: string[];
} {
  const text = (bio ?? "").toLowerCase();
  const openSignals = ["open to work", "looking for", "available for", "seeking", "open to opportunities", "hire me", "available", "job hunt"];
  const freelanceSignals = ["freelance", "contractor", "consulting", "independent", "self-employed", "available for hire"];
  const switchSignals = ["previously", "ex-", "former", "left", "moved on", "new chapter"];
  const upskillSignals = ["learning", "studying", "transitioning", "switching to", "building with ai", "exploring"];

  let sw = 0.25;
  let hookType = "soft_curiosity";
  const reasons: string[] = [];
  const positiveSignals: string[] = [];

  for (const s of openSignals) {
    if (text.includes(s)) {
      sw = Math.max(sw, 0.85);
      hookType = "direct_job_pitch";
      reasons.push("Open signal in bio");
      positiveSignals.push("Open to work signal");
      break;
    }
  }
  for (const s of freelanceSignals) {
    if (text.includes(s)) {
      sw = Math.max(sw, 0.72);
      hookType = "distribution_fix";
      reasons.push("Freelance signal");
      positiveSignals.push("Freelance/contractor signal");
      break;
    }
  }
  for (const s of switchSignals) {
    if (text.includes(s)) {
      sw = Math.max(sw, 0.65);
      hookType = "trajectory";
      reasons.push("Career transition signal");
      positiveSignals.push("Career transition signal");
      break;
    }
  }
  for (const s of upskillSignals) {
    if (text.includes(s)) {
      sw = Math.max(sw, 0.58);
      hookType = "trajectory";
      reasons.push("Upskilling signal");
      positiveSignals.push("Upskilling signal");
      break;
    }
  }

  const switchReason = reasons.join(", ") || "No explicit signal";

  let state = "STABLE";
  if (sw >= 0.80) state = "SWITCHING";
  else if (sw >= 0.60) state = "OPENING";
  else if (sw >= 0.45) state = "OPENING";

  return { switchProbability: sw, state, switchReason, hookType, positiveSignals };
}

// Activation score: bio signal + account recency + last activity

function computeActivationScore(
  switchProbability: number,
  accountCreatedAt: string | null,
  repos: GitHubRepo[]
): number {
  let score = switchProbability;

  // Account creation recency bonus
  // Accounts created < 1 year ago → +0.10 (new accounts are more mobile)
  // Accounts created 1–2 years ago → +0.05
  if (accountCreatedAt) {
    const ageMs = Date.now() - new Date(accountCreatedAt).getTime();
    const ageYears = ageMs / (365.25 * 24 * 60 * 60 * 1000);
    if (ageYears < 1) score = Math.min(score + 0.10, 1.0);
    else if (ageYears < 2) score = Math.min(score + 0.05, 1.0);
  }

  // Recent repo activity bonus
  // Pushed a repo in the last 30 days → +0.05 (actively building = moveable)
  // Pushed in last 90 days → +0.03
  if (repos.length > 0) {
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const hasVeryRecent = repos.some((r) => r.pushed_at && new Date(r.pushed_at).getTime() > thirtyDaysAgo);
    const hasRecent = repos.some((r) => r.pushed_at && new Date(r.pushed_at).getTime() > ninetyDaysAgo);
    if (hasVeryRecent) score = Math.min(score + 0.05, 1.0);
    else if (hasRecent) score = Math.min(score + 0.03, 1.0);
  }

  return Math.round(score * 1000) / 1000;
}

// Qualification score

interface QualificationResult {
  qualificationScore: number;
  forkRatio: number;
  repoLanguages: string[];
  positiveSignalsFromRepos: string[];
}

// Location relevance: DACH + nearshore EU markets score highest for our use case
function computeLocationRelevance(location: string | null): number {
  if (!location) return 0;
  const loc = location.toLowerCase();
  const dachTerms = ["germany", "deutschland", "berlin", "munich", "münchen", "hamburg", "frankfurt", "cologne", "köln",
    "austria", "österreich", "vienna", "wien", "switzerland", "zürich", "zurich", "bern"];
  const nearshoreTerms = ["poland", "polska", "warsaw", "wroclaw", "kraków", "krakow", "portugal", "lisbon", "porto",
    "spain", "barcelona", "madrid", "czech", "prague", "slovakia", "romania", "bucharest", "ukraine", "kyiv"];
  const remoteTerms = ["remote", "worldwide", "global", "anywhere", "eu", "europe", "european"];
  if (dachTerms.some((t) => loc.includes(t))) return 10;
  if (nearshoreTerms.some((t) => loc.includes(t))) return 7;
  if (remoteTerms.some((t) => loc.includes(t))) return 5;
  return 2;
}

function computeQualificationScore(
  user: GitHubUser,
  top5Repos: GitHubRepo[],
  redFlagCount: number
): QualificationResult {
  const repos_count = user.public_repos ?? 0;
  const followers = user.followers ?? 0;
  const bio = user.bio ?? "";

  // Repo substance (0-30 pts) — uses public_repos count (total, not just top 5)
  const repoScore = Math.min(Math.log10(Math.max(repos_count, 1)) / Math.log10(50), 1.0) * 30;

  // Follower credibility (0-15 pts)
  const followerScore = followers > 0 ? Math.min(followers / 200, 1.0) * 15 : 1.5;

  // Bio quality (0-13 pts): length + tech terms
  const techTerms = ["typescript", "javascript", "python", "php", "react", "node", "vue", "angular",
    "golang", "rust", "java", "kotlin", "swift", "fullstack", "backend", "frontend",
    "ml", "ai", "devops", "kubernetes", "aws", "docker", "graphql", "api"];
  const bioLower = bio.toLowerCase();
  const techMatches = techTerms.filter((t) => bioLower.includes(t)).length;
  const bioScore = Math.min(bio.length / 150, 1.0) * 7 + Math.min(techMatches / 3, 1.0) * 6;

  // Location relevance (0-10 pts) — DACH = 10, nearshore EU = 7, remote = 5, other = 2
  const locationScore = computeLocationRelevance(user.location);

  // Repo enrichment from top 5 repos (0-22 pts)
  let repoEnrichmentScore = 0;
  const positiveSignalsFromRepos: string[] = [];
  const repoLanguagesSet = new Set<string>();
  let forkRatio = 0;

  if (top5Repos.length > 0) {
    const ownedRepos = top5Repos.filter((r) => !r.fork);
    forkRatio = (top5Repos.length - ownedRepos.length) / top5Repos.length;

    for (const r of top5Repos) {
      if (r.language) repoLanguagesSet.add(r.language);
    }
    const langDiversity = Math.min(repoLanguagesSet.size / 3, 1.0) * 8;

    const threeMonthsAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const recentRepos = top5Repos.filter((r) => r.pushed_at && new Date(r.pushed_at).getTime() > threeMonthsAgo);
    const activityScore = Math.min(recentRepos.length / 2, 1.0) * 7;
    if (recentRepos.length > 0) positiveSignalsFromRepos.push(`${recentRepos.length} of top-5 repos active in last 90 days`);

    const totalStars = ownedRepos.reduce((s, r) => s + (r.stargazers_count ?? 0), 0);
    const starScore = Math.min(totalStars / 20, 1.0) * 4;
    if (totalStars > 0) positiveSignalsFromRepos.push(`${totalStars} stars on top-5 own repos`);

    const tutorialPenalty = top5Repos.filter((r) => isTutorialRepo(r.name, r.description)).length * 2;
    const forkPenalty = forkRatio > 0.6 ? (forkRatio - 0.6) * 8 : 0;

    repoEnrichmentScore = langDiversity + activityScore + starScore - tutorialPenalty - forkPenalty;
    if (ownedRepos.length >= 3) positiveSignalsFromRepos.push(`${ownedRepos.length} owned repos in top-5`);
  }

  // Stack clarity from bio (0-10 pts)
  const stackTerms = ["fullstack", "full-stack", "backend", "frontend", "devops", "ml engineer", "data engineer"];
  const stackClarity = stackTerms.some((t) => bioLower.includes(t)) ? 10 : techMatches >= 2 ? 6 : 2;

  // Red flag penalty (5 pts each)
  const redFlagPenalty = redFlagCount * 5;

  const raw = repoScore + followerScore + bioScore + locationScore + repoEnrichmentScore + stackClarity - redFlagPenalty;
  const qualificationScore = Math.max(0, Math.min(100, Math.round(raw)));

  return {
    qualificationScore,
    forkRatio: Math.round(forkRatio * 100) / 100,
    repoLanguages: Array.from(repoLanguagesSet),
    positiveSignalsFromRepos,
  };
}

// Evidence density

function computeEvidence(user: GitHubUser, repos: GitHubRepo[]): {
  evidenceCount: number;
  confidenceLevel: "low" | "medium" | "high";
} {
  let count = 0;
  if (user.bio && user.bio.length > 20) count++;
  if (repos.length >= 5) count++;
  if (user.email || user.blog) count++;
  if (user.followers > 10) count++;
  if (repos.some((r) => (r.stargazers_count ?? 0) > 0 && !r.fork)) count++;

  const confidenceLevel: "low" | "medium" | "high" =
    count >= 4 ? "high" : count >= 3 ? "medium" : "low";

  return { evidenceCount: count, confidenceLevel };
}

// Priority and legacy scores

function computePriorityScore(qualificationScore: number, activationScore: number, contactability: number): number {
  return Math.round(Math.min(
    (qualificationScore / 100) * 0.45 + activationScore * 0.30 + contactability * 0.25,
    1.0
  ) * 1000) / 1000;
}

function computeOutreachPriority(alpha: number, sw: number, contact: number): number {
  return Math.round(Math.min((alpha * 0.45) + (sw * 0.35) + (contact * 0.20), 1.0) * 1000) / 1000;
}

function computePlacementEnergy(alpha: number, sw: number, contact: number, state: string): number {
  const stateMultiplier = state === "URGENT" ? 1.0 : state === "SWITCHING" ? 0.85 : state === "OPENING" ? 0.6 : 0.3;
  return Math.min(Math.round((alpha * 0.4 + sw * 0.4 + contact * 0.2) * stateMultiplier * 100), 100);
}

// Profile scoring orchestrator

function scoreProfile(user: GitHubUser, repos: GitHubRepo[], bucket: string): {
  alphaScore: number;
  switchProbability: number;
  activationScore: number;
  contactability: number;
  qualificationScore: number;
  priorityScore: number;
  evidenceCount: number;
  confidenceLevel: "low" | "medium" | "high";
  redFlagCount: number;
  redFlags: string[];
  positiveSignals: string[];
  forkRatio: number;
  repoLanguages: string[];
  state: string;
  candidateType: string;
  hookType: string;
  bestChannel: string;
  switchReason: string;
} {
  const repos_count = user.public_repos ?? 0;
  const followers = user.followers ?? 0;

  // Legacy alpha score (kept for backward compat display)
  const repoScoreLegacy = Math.min(Math.log10(Math.max(repos_count, 1)) / Math.log10(50), 1.0);
  const followerScoreLegacy = followers > 0 ? Math.min(followers / 200, 1.0) : 0.1;
  const alphaScore = Math.round((repoScoreLegacy * 0.7 + followerScoreLegacy * 0.3) * 100) / 100;

  // Bio scoring
  const bioResult = scoreBio(user.bio);

  // Activation score uses full repo list for recent-activity signals
  const activationScore = computeActivationScore(bioResult.switchProbability, user.created_at, repos);

  // Red flags and qualification scoring operate on top 5 repos only (per spec)
  const top5Repos = repos.slice(0, 5);
  const { redFlagCount, redFlags } = computeRedFlags(user, top5Repos);

  const {
    qualificationScore,
    forkRatio,
    repoLanguages,
    positiveSignalsFromRepos,
  } = computeQualificationScore(user, top5Repos, redFlagCount);

  // Evidence density uses full repo list
  const { evidenceCount, confidenceLevel } = computeEvidence(user, repos);

  // Contactability
  let contactability = 0.25;
  if (user.email) contactability = 0.85;
  else if (user.blog) contactability = 0.60;
  else if (user.twitter_username) contactability = 0.45;

  // Priority score (new ranking metric)
  const priorityScore = computePriorityScore(qualificationScore, activationScore, contactability);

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

  // Combine positive signals
  const positiveSignals = [...bioResult.positiveSignals, ...positiveSignalsFromRepos];

  return {
    alphaScore,
    switchProbability: bioResult.switchProbability,
    activationScore,
    contactability,
    qualificationScore,
    priorityScore,
    evidenceCount,
    confidenceLevel,
    redFlagCount,
    redFlags,
    positiveSignals,
    forkRatio,
    repoLanguages,
    state: bioResult.state,
    candidateType,
    hookType: bioResult.hookType,
    bestChannel,
    switchReason: bioResult.switchReason,
  };
}

type TemplateScoreBreakdown = {
  baseQualification: number;
  templateDelta: number;
  finalQualification: number;
  reasons: string[];
};

// Apply role template scoring adjustments on top of base scoreProfile results
// Returns extended scores including templateScoreDelta and templateScoreBreakdown
function applyTemplateScoreAdjustments(
  scores: ReturnType<typeof scoreProfile>,
  user: GitHubUser,
  repos: GitHubRepo[],
  roleTemplate: typeof roleTemplatesTable.$inferSelect
): ReturnType<typeof scoreProfile> & { templateScoreDelta: number; templateScoreBreakdown: TemplateScoreBreakdown } {
  const baseQualification = scores.qualificationScore ?? 0;
  let qualificationScore = baseQualification;
  let priorityScore = scores.priorityScore;
  const reasons: string[] = [];

  const langs = (scores.repoLanguages ?? []).map((l) => l.toLowerCase());
  const bio = (user.bio ?? "").toLowerCase();
  const company = (user.company ?? "").toLowerCase();
  const location = (user.location ?? "").toLowerCase();
  const repoTopics = repos.flatMap((r) => r.topics ?? []).map((t) => t.toLowerCase());
  const allSignals = [...langs, bio, company, ...repoTopics];

  // mustHaveStack: +10 per matched term (up to +30); -15 per missing term (penalty)
  const mustHaveStack = roleTemplate.mustHaveStack ?? [];
  let mustMatchCount = 0;
  let mustMissCount = 0;
  for (const term of mustHaveStack) {
    const t = term.toLowerCase();
    const matched = allSignals.some((s) => s.includes(t));
    if (matched) {
      mustMatchCount++;
      reasons.push(`must-have match: ${term}`);
    } else {
      mustMissCount++;
      reasons.push(`must-have missing: ${term}`);
    }
  }
  qualificationScore = Math.max(0, Math.min(100,
    qualificationScore + mustMatchCount * 10 - mustMissCount * 15
  ));

  // niceToHaveStack: +5 per matched term (up to +20)
  const niceToHaveStack = roleTemplate.niceToHaveStack ?? [];
  let niceMatchCount = 0;
  for (const term of niceToHaveStack) {
    const t = term.toLowerCase();
    if (allSignals.some((s) => s.includes(t))) {
      niceMatchCount++;
      reasons.push(`nice-to-have match: ${term}`);
    }
  }
  qualificationScore = Math.max(0, Math.min(100,
    qualificationScore + Math.min(niceMatchCount * 5, 20)
  ));

  // preferredLocations: +8 priority boost if location matches, explicit reason either way
  const preferredLocations: string[] = roleTemplate.preferredLocations ?? [];
  if (preferredLocations.length > 0) {
    const locationMatch = preferredLocations.some(
      (loc: string) => location.includes(loc.toLowerCase()) || loc.toLowerCase().includes(location)
    );
    if (locationMatch) {
      priorityScore = Math.min(100, priorityScore + 8);
      reasons.push("preferred location match");
    } else {
      reasons.push(`no preferred location match (expected: ${preferredLocations.slice(0, 2).join(", ")})`);
    }
  }

  const templateDelta = Math.round(qualificationScore - baseQualification);

  return {
    ...scores,
    qualificationScore,
    priorityScore,
    templateScoreDelta: templateDelta,
    templateScoreBreakdown: {
      baseQualification,
      templateDelta,
      finalQualification: qualificationScore,
      reasons,
    },
  };
}

// GitHub API helpers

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

async function fetchUserRepos(login: string): Promise<GitHubRepo[]> {
  const res = await fetch(`${GITHUB_API}/users/${login}/repos?sort=updated&per_page=10`, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!res.ok) return [];
  return res.json() as Promise<GitHubRepo[]>;
}

// GitHub Extended Signals — commit frequency, issue comments, pushed_at recency, repo topics

interface GitHubExtendedSignals {
  commitFrequency90d: number;
  issueCommentCount: number;
  pushedAtRecency: number;
  topicTags: string[];
}

async function fetchGitHubExtendedSignals(login: string): Promise<GitHubExtendedSignals> {
  if (!GITHUB_TOKEN) return { commitFrequency90d: 0, issueCommentCount: 0, pushedAtRecency: 0, topicTags: [] };

  const headers = {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  const since90d = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]!;

  const [commitsRes, issueCommentsRes, reposRes] = await Promise.allSettled([
    fetch(`${GITHUB_API}/search/commits?q=author:${login}+committer-date:>=${since90d}&per_page=1`, {
      headers: { ...headers, Accept: "application/vnd.github.cloak-preview+json" },
    }),
    fetch(`${GITHUB_API}/search/issues?q=commenter:${login}+type:issue+updated:>=${since90d}&per_page=1`, { headers }),
    fetch(`${GITHUB_API}/users/${login}/repos?sort=pushed&per_page=10`, { headers }),
  ]);

  let commitCount = 0;
  if (commitsRes.status === "fulfilled" && commitsRes.value.ok) {
    const d = await commitsRes.value.json() as { total_count: number };
    commitCount = d.total_count ?? 0;
  }

  let issueCommentCount = 0;
  if (issueCommentsRes.status === "fulfilled" && issueCommentsRes.value.ok) {
    const d = await issueCommentsRes.value.json() as { total_count: number };
    issueCommentCount = d.total_count ?? 0;
  }

  let pushedAtRecency = 0;
  const topicTags: string[] = [];

  if (reposRes.status === "fulfilled" && reposRes.value.ok) {
    const repos = await reposRes.value.json() as Array<{ pushed_at?: string; topics?: string[] }>;
    if (repos.length > 0) {
      const latestPush = repos[0]?.pushed_at;
      if (latestPush) {
        const daysAgo = (Date.now() - new Date(latestPush).getTime()) / (1000 * 60 * 60 * 24);
        pushedAtRecency = Math.max(0, Math.round(100 - daysAgo));
      }
      for (const repo of repos) {
        topicTags.push(...(repo.topics ?? []));
      }
    }
  }

  return {
    commitFrequency90d: commitCount,
    issueCommentCount,
    pushedAtRecency: Math.max(0, pushedAtRecency),
    topicTags: [...new Set(topicTags)].slice(0, 10),
  };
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

// Routes

router.get("/buckets", (_req, res) => {
  const buckets = Object.entries(SEARCH_BUCKETS).map(([key, val]) => ({
    key,
    label: val.label,
    description: val.description,
    queryCount: val.queries.length,
  }));
  res.json(buckets);
});

router.post("/run", async (req, res) => {
  if (!GITHUB_TOKEN) {
    res.status(400).json({ error: "GITHUB_TOKEN not configured" });
    return;
  }

  const { bucket, queryIndex, customQuery, perPage = 8, roleTemplateId } = req.body as {
    bucket?: string;
    queryIndex?: number;
    customQuery?: string;
    perPage?: number;
    roleTemplateId?: number;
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

  // Fetch role template context if provided
  let roleTemplate: typeof roleTemplatesTable.$inferSelect | null = null;
  if (roleTemplateId) {
    const [tpl] = await db.select().from(roleTemplatesTable).where(eq(roleTemplatesTable.id, roleTemplateId));
    roleTemplate = tpl ?? null;
  }

  // Effective min qualification score: role template overrides default bucket logic
  const effectiveMinQualScore = roleTemplate?.minQualificationScore ?? 45;

  try {
    let logins: string[] = [];
    if (isRepoSearch) {
      logins = await searchGitHubRepos(query, perPage);
    } else {
      const users = await searchGitHubUsers(query, perPage);
      logins = users.map((u) => u.login);
    }

    const results = [];
    const rejected = [];

    for (const login of logins.slice(0, perPage)) {
      const user = await fetchGitHubUser(login);
      if (!user) continue;

      // Hard rejection check
      const rejection = hardRejectCheck(user);
      if (rejection.rejected) {
        rejected.push({ username: login, reason: rejection.reason });
        continue;
      }

      // Reject terms from role template
      if (roleTemplate?.rejectTerms?.length) {
        const bio = (user.bio ?? "").toLowerCase();
        const company = (user.company ?? "").toLowerCase();
        const rejected_term = roleTemplate.rejectTerms.find(
          (term: string) => bio.includes(term.toLowerCase()) || company.includes(term.toLowerCase())
        );
        if (rejected_term) {
          rejected.push({ username: login, reason: `Role template reject term: ${rejected_term}` });
          continue;
        }
      }

      // Fetch real repos for enrichment
      const repos = await fetchUserRepos(login);

      let scores = scoreProfile(user, repos, bucket ?? "dach_senior_fit");

      // Apply role template scoring adjustments (stack boosts, location priority)
      if (roleTemplate) {
        scores = applyTemplateScoreAdjustments(scores, user, repos, roleTemplate);
      }

      // Apply role template qualification filter
      const qualScore = scores.qualificationScore ?? 0;
      if (qualScore < effectiveMinQualScore) {
        rejected.push({ username: login, reason: `Below role template min qual score (${qualScore} < ${effectiveMinQualScore})` });
        continue;
      }

      // GitHub Extended Signals — commit frequency (90d), issue comments, pushed_at recency, repo topics
      const extendedSignals = await fetchGitHubExtendedSignals(login);

      const outreachPriority = computeOutreachPriority(scores.alphaScore, scores.switchProbability, scores.contactability);
      const placementEnergy = computePlacementEnergy(scores.alphaScore, scores.switchProbability, scores.contactability, scores.state);

      // Check if already in DB
      const existing = await db.select().from(candidatesTable).where(eq(candidatesTable.username, user.login));

      // Role template overrides: hook and channel recommendations take precedence over archetype defaults
      const effectiveHookType = roleTemplate?.hookRecommendation ?? scores.hookType;
      const effectiveBestChannel = roleTemplate?.channelRecommendation ?? scores.bestChannel;

      // Merge repo topics into stack tags
      const allTopicTags = [...new Set([...scores.repoLanguages, ...extendedSignals.topicTags])];

      results.push({
        username: user.login,
        fullName: user.name,
        location: user.location,
        profileUrl: user.html_url,
        avatarUrl: user.avatar_url,
        role: null,
        stack: allTopicTags.length > 0 ? allTopicTags : [],
        bio: user.bio,
        publicRepos: user.public_repos,
        followers: user.followers,
        email: user.email,
        blog: user.blog,
        ...scores,
        hookType: effectiveHookType,
        bestChannel: effectiveBestChannel,
        outreachPriority,
        placementEnergy,
        alreadyImported: existing.length > 0,
        roleTemplateId: roleTemplateId ?? null,
        roleTemplateName: roleTemplate?.name ?? null,
        extendedSignals,
        importedFrom: "github",
      });
    }

    // Sort by priority score (new) then outreach priority (legacy)
    results.sort((a, b) => b.priorityScore - a.priorityScore || b.outreachPriority - a.outreachPriority);

    res.json({
      query,
      results,
      rejected,
      rejectedCount: rejected.length,
      roleTemplate: roleTemplate ? { id: roleTemplate.id, name: roleTemplate.name } : null,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

router.post("/import", async (req, res) => {
  if (!GITHUB_TOKEN) {
    res.status(400).json({ error: "GITHUB_TOKEN not configured" });
    return;
  }

  const { username, bucket, role, stack, sourceQuery, roleTemplateId: importRoleTemplateId } = req.body as {
    username: string;
    bucket?: string;
    role?: string;
    stack?: string[];
    sourceQuery?: string;
    roleTemplateId?: number;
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

  // Hard rejection at import time
  const rejection = hardRejectCheck(user);
  if (rejection.rejected) {
    res.status(422).json({ error: `Candidate rejected: ${rejection.reason}`, reason: rejection.reason });
    return;
  }

  // Fetch real repos for enrichment
  const repos = await fetchUserRepos(username);

  let scores = scoreProfile(user, repos, bucket ?? "dach_senior_fit");

  // Fetch role template for import override
  let importRoleTemplate: typeof roleTemplatesTable.$inferSelect | null = null;
  if (importRoleTemplateId) {
    const [tpl] = await db.select().from(roleTemplatesTable).where(eq(roleTemplatesTable.id, importRoleTemplateId));
    importRoleTemplate = tpl ?? null;
  }

  // Apply template-aware scoring adjustments (mustHaveStack boosts, niceToHaveStack boosts, location priority)
  let templateScoreDeltaValue: number | null = null;
  let templateScoreReasonsValue: string[] | null = null;
  if (importRoleTemplate) {
    const adjusted = applyTemplateScoreAdjustments(scores, user, repos, importRoleTemplate);
    templateScoreDeltaValue = adjusted.templateScoreDelta;
    templateScoreReasonsValue = adjusted.templateScoreBreakdown.reasons;
    scores = adjusted;
  }

  const outreachPriority = computeOutreachPriority(scores.alphaScore, scores.switchProbability, scores.contactability);
  const placementEnergy = computePlacementEnergy(scores.alphaScore, scores.switchProbability, scores.contactability, scores.state);

  // Role template overrides: hook and channel recommendations take precedence over archetype defaults
  const finalHookType = importRoleTemplate?.hookRecommendation ?? scores.hookType;
  const finalBestChannel = importRoleTemplate?.channelRecommendation ?? scores.bestChannel;

  // Infer stack from repo languages if not provided
  const finalStack = (stack && stack.length > 0) ? stack : scores.repoLanguages;

  const [created] = await db.insert(candidatesTable).values({
    username: user.login,
    fullName: user.name ?? null,
    location: user.location ?? null,
    profileUrl: user.html_url,
    avatarUrl: user.avatar_url,
    role: role ?? null,
    stack: finalStack,
    candidateType: scores.candidateType as typeof candidatesTable.$inferInsert["candidateType"],
    state: scores.state as typeof candidatesTable.$inferInsert["state"],
    alphaScore: scores.alphaScore,
    switchProbability: scores.switchProbability,
    contactability: scores.contactability,
    outreachPriority,
    placementEnergy,
    qualificationScore: scores.qualificationScore,
    activationScore: scores.activationScore,
    priorityScore: scores.priorityScore,
    evidenceCount: scores.evidenceCount,
    confidenceLevel: scores.confidenceLevel,
    redFlagCount: scores.redFlagCount,
    redFlags: scores.redFlags,
    positiveSignals: scores.positiveSignals,
    forkRatio: scores.forkRatio,
    repoLanguages: scores.repoLanguages,
    feedStatus: "staged",
    importedFromBucket: bucket ?? null,
    importedFromQuery: sourceQuery ?? null,
    importedWithRoleTemplateId: importRoleTemplateId ?? null,
    templateScoreDelta: templateScoreDeltaValue,
    templateScoreReasons: templateScoreReasonsValue,
    hookType: finalHookType,
    bestChannel: finalBestChannel,
    switchReason: scores.switchReason,
    notes: user.bio ?? null,
    importedFrom: "github",
  }).returning();

  res.status(201).json({
    id: created!.id,
    username: created!.username,
    outreachPriority: created!.outreachPriority,
    placementEnergy: created!.placementEnergy,
    priorityScore: created!.priorityScore,
    qualificationScore: created!.qualificationScore,
    confidenceLevel: created!.confidenceLevel,
    redFlagCount: created!.redFlagCount,
    state: created!.state,
  });
});

export default router;
