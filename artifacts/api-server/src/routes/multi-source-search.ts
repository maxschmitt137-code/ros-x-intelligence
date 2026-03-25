import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { candidatesTable, dataSourceSettingsTable } from "@workspace/db/schema";
import { eq, or } from "drizzle-orm";

const router: IRouter = Router();

// ─── Shared helpers ──────────────────────────────────────────────────────────

const DACH_TERMS = ["germany", "deutschland", "berlin", "munich", "münchen", "hamburg", "frankfurt", "cologne", "köln",
  "austria", "österreich", "vienna", "wien", "switzerland", "zürich", "zurich", "bern",
  "poland", "polska", "warsaw", "wroclaw", "kraków", "krakow"];
const REMOTE_TERMS = ["remote", "worldwide", "global", "anywhere", "europe", "european"];

function isDachOrRemote(location: string | null | undefined): boolean {
  if (!location) return false;
  const loc = location.toLowerCase();
  return DACH_TERMS.some(t => loc.includes(t)) || REMOTE_TERMS.some(t => loc.includes(t));
}

function computeLocationRelevance(location: string | null | undefined): number {
  if (!location) return 0;
  const loc = location.toLowerCase();
  const dachTerms = ["germany", "deutschland", "berlin", "munich", "münchen", "hamburg", "frankfurt", "cologne", "köln",
    "austria", "österreich", "vienna", "wien", "switzerland", "zürich", "zurich", "bern"];
  const nearshoreTerms = ["poland", "polska", "warsaw", "wroclaw", "kraków", "krakow", "portugal", "lisbon", "porto",
    "spain", "barcelona", "madrid", "czech", "prague"];
  const remoteTerms = ["remote", "worldwide", "global", "anywhere", "eu", "europe", "european"];
  if (dachTerms.some(t => loc.includes(t))) return 10;
  if (nearshoreTerms.some(t => loc.includes(t))) return 7;
  if (remoteTerms.some(t => loc.includes(t))) return 5;
  return 2;
}

function computeConfidenceLevel(score: number): "low" | "medium" | "high" {
  if (score >= 65) return "high";
  if (score >= 45) return "medium";
  return "low";
}

async function checkDuplicate(username: string, email?: string | null): Promise<boolean> {
  const conditions = [eq(candidatesTable.username, username)];
  if (email) conditions.push(eq(candidatesTable.username, email));
  const rows = await db.select({ id: candidatesTable.id }).from(candidatesTable).where(or(...conditions)).limit(1);
  return rows.length > 0;
}

// ─── Shared result type ──────────────────────────────────────────────────────

interface SourceResult {
  username: string;
  fullName: string | null;
  location: string | null;
  profileUrl: string;
  avatarUrl: string | null;
  bio: string | null;
  email: string | null;
  stack: string[];
  importedFrom: string;
  sourceReputation: number;
  sourceTags: string[];
  qualificationScore: number;
  confidenceLevel: "low" | "medium" | "high";
  switchProbability: number;
  contactability: number;
  alphaScore: number;
  outreachPriority: number;
  candidateType: string;
  state: string;
  alreadyImported: boolean;
  hookType: string;
  bestChannel: string;
  switchReason: string;
}

// ─── Stack Overflow ──────────────────────────────────────────────────────────

async function searchStackOverflow(tag: string, location: string, page: number = 1): Promise<SourceResult[]> {
  const params = new URLSearchParams({
    page: String(page),
    pagesize: "20",
    order: "desc",
    sort: "reputation",
    tagged: tag,
    site: "stackoverflow",
    filter: "!-*f(6s6U8Q9b",
  });
  if (location) params.set("location", location);

  const url = `https://api.stackexchange.com/2.3/users?${params}`;
  const res = await fetch(url, { headers: { "Accept-Encoding": "identity" } });
  if (!res.ok) throw new Error(`Stack Overflow API error ${res.status}`);

  const data = await res.json() as {
    items: Array<{
      user_id: number;
      display_name: string;
      reputation: number;
      accept_rate?: number;
      answer_count?: number;
      location?: string;
      website_url?: string;
      profile_image?: string;
      link: string;
      about_me?: string;
    }>;
  };

  const results: SourceResult[] = [];
  for (const user of (data.items ?? [])) {
    const loc = user.location ?? null;
    if (!isDachOrRemote(loc)) continue;

    const rep = user.reputation ?? 0;
    const accepts = user.accept_rate ?? 0;
    const answers = user.answer_count ?? 0;

    const alphaScore = Math.min(Math.log10(Math.max(rep, 10)) / Math.log10(50000), 1.0);
    const qualScore = Math.round(
      Math.min((rep / 5000) * 40, 40) +
      Math.min((accepts / 100) * 20, 20) +
      Math.min((answers / 200) * 20, 20) +
      computeLocationRelevance(loc) * 2
    );

    const contactability = user.website_url ? 0.6 : 0.25;
    const switchProbability = 0.30;
    const outreachPriority = Math.round((alphaScore * 0.45 + switchProbability * 0.35 + contactability * 0.20) * 100) / 100;

    results.push({
      username: `so_${user.user_id}`,
      fullName: user.display_name,
      location: loc,
      profileUrl: user.link,
      avatarUrl: user.profile_image ?? null,
      bio: user.about_me ? user.about_me.replace(/<[^>]*>/g, "").slice(0, 300) : null,
      email: null,
      stack: [tag],
      importedFrom: "stackoverflow",
      sourceReputation: rep,
      sourceTags: [tag],
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability,
      contactability,
      alphaScore: Math.round(alphaScore * 100) / 100,
      outreachPriority,
      candidateType: "Dark Talent",
      state: "STABLE",
      alreadyImported: false,
      hookType: "soft_curiosity",
      bestChannel: user.website_url ? "Website" : "Stack Overflow DM",
      switchReason: `SO reputation ${rep} with ${answers} answers`,
    });
  }
  return results;
}

// ─── HackerNews "Who Wants to Be Hired" ─────────────────────────────────────

async function searchHackerNews(tag: string = ""): Promise<SourceResult[]> {
  const res = await fetch(
    `https://hn.algolia.com/api/v1/search_by_date?query=%22who+wants+to+be+hired%22&tags=story&hitsPerPage=1`
  );
  if (!res.ok) throw new Error(`HN Algolia error ${res.status}`);
  const searchData = await res.json() as { hits: Array<{ objectID: string; title: string }> };
  const hits = searchData.hits ?? [];
  if (hits.length === 0) return [];

  const storyId = hits[0]!.objectID;

  const commentsRes = await fetch(
    `https://hn.algolia.com/api/v1/search?tags=comment,story_${storyId}&hitsPerPage=100`
  );
  if (!commentsRes.ok) throw new Error(`HN comments error ${commentsRes.status}`);
  const commentsData = await commentsRes.json() as {
    hits: Array<{ author: string; comment_text: string; created_at: string; objectID: string }>;
  };

  const results: SourceResult[] = [];
  const seen = new Set<string>();

  for (const comment of (commentsData.hits ?? [])) {
    if (!comment.comment_text || !comment.author) continue;
    if (seen.has(comment.author)) continue;

    const text = comment.comment_text.replace(/<[^>]*>/g, "").slice(0, 600);
    const textLower = text.toLowerCase();

    if (!isDachOrRemote(textLower) && !textLower.includes("remote")) continue;

    if (tag && !textLower.includes(tag.toLowerCase())) continue;

    seen.add(comment.author);

    const skills: string[] = [];
    const techTerms = ["typescript", "javascript", "python", "rust", "go", "java", "kotlin", "swift",
      "react", "node", "vue", "angular", "php", "kubernetes", "docker", "aws", "gcp", "azure",
      "graphql", "postgresql", "postgres", "redis", "fullstack", "backend", "frontend", "devops",
      "ml", "machine learning", "ai", "data engineering", "elixir", "scala", "haskell", "c++", "c#"];
    for (const term of techTerms) {
      if (textLower.includes(term)) skills.push(term);
    }

    const alphaScore = 0.40;
    const qualScore = 45 + Math.min(skills.length * 3, 20);
    const contactability = textLower.includes("email") || textLower.includes("@") ? 0.65 : 0.35;

    results.push({
      username: `hn_${comment.author}`,
      fullName: comment.author,
      location: null,
      profileUrl: `https://news.ycombinator.com/user?id=${comment.author}`,
      avatarUrl: null,
      bio: text.slice(0, 300),
      email: null,
      stack: skills.slice(0, 8),
      importedFrom: "hackernews",
      sourceReputation: 0,
      sourceTags: skills.slice(0, 5),
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: 0.75,
      contactability,
      alphaScore,
      outreachPriority: Math.round((alphaScore * 0.45 + 0.75 * 0.35 + contactability * 0.20) * 100) / 100,
      candidateType: "Active Hunter",
      state: "SWITCHING",
      alreadyImported: false,
      hookType: "direct_job_pitch",
      bestChannel: "HackerNews DM",
      switchReason: "Actively seeking in Who Wants to Be Hired thread",
    });
  }

  return results.slice(0, 20);
}

// ─── Dev.to ──────────────────────────────────────────────────────────────────

async function searchDevTo(tag: string): Promise<SourceResult[]> {
  const res = await fetch(
    `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=30&top=30`,
    { headers: { "Accept": "application/json" } }
  );
  if (!res.ok) throw new Error(`Dev.to API error ${res.status}`);

  const articles = await res.json() as Array<{
    user: {
      username: string;
      name: string;
      profile_image: string;
      github_username?: string;
      website_url?: string;
    };
    published_at: string;
    positive_reactions_count: number;
    comments_count: number;
    reading_time_minutes: number;
    tags: string;
  }>;

  const authorMap = new Map<string, typeof articles[0]>();
  for (const article of articles) {
    if (!authorMap.has(article.user.username)) {
      authorMap.set(article.user.username, article);
    }
  }

  const results: SourceResult[] = [];
  for (const [username, article] of authorMap) {
    const reactions = article.positive_reactions_count ?? 0;
    const readingTime = article.reading_time_minutes ?? 0;
    const isHiddenOperator = reactions < 200 && readingTime >= 5;

    if (!isHiddenOperator && reactions < 50) continue;

    const tagsList = (article.tags ?? "").split(",").map((t: string) => t.trim()).filter(Boolean);
    const alphaScore = Math.min(reactions / 2000 + 0.3, 0.85);
    const qualScore = Math.round(35 + Math.min(reactions / 50, 25) + Math.min(readingTime / 2, 15) + (isHiddenOperator ? 10 : 0));
    const contactability = article.user.website_url ? 0.55 : 0.30;

    results.push({
      username: `devto_${username}`,
      fullName: article.user.name,
      location: null,
      profileUrl: `https://dev.to/${username}`,
      avatarUrl: article.user.profile_image ?? null,
      bio: null,
      email: null,
      stack: tagsList.slice(0, 6),
      importedFrom: "devto",
      sourceReputation: reactions,
      sourceTags: tagsList.slice(0, 6),
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: 0.30,
      contactability,
      alphaScore: Math.round(alphaScore * 100) / 100,
      outreachPriority: Math.round((alphaScore * 0.45 + 0.30 * 0.35 + contactability * 0.20) * 100) / 100,
      candidateType: isHiddenOperator ? "Dark Talent" : "Passive Builder",
      state: "STABLE",
      alreadyImported: false,
      hookType: isHiddenOperator ? "soft_curiosity" : "distribution_fix",
      bestChannel: article.user.website_url ? "Website" : "Dev.to DM",
      switchReason: isHiddenOperator ? "Low-follower high-quality writer — Hidden Operator" : `${reactions} reactions on dev.to`,
    });
  }

  return results.slice(0, 15);
}

// ─── Hashnode ────────────────────────────────────────────────────────────────

async function searchHashnode(tag: string): Promise<SourceResult[]> {
  const query = `
    query TagArticles($slug: String!) {
      tag(slug: $slug) {
        posts(first: 30) {
          edges {
            node {
              author {
                username
                name
                profilePicture
                socialMediaLinks { website twitter }
                tagline
                location
              }
              reactionCount
              readTimeInMinutes
              tags { name slug }
              publishedAt
            }
          }
        }
      }
    }
  `;

  const res = await fetch("https://gql.hashnode.com", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { slug: tag } }),
  });
  if (!res.ok) throw new Error(`Hashnode GraphQL error ${res.status}`);

  const data = await res.json() as {
    data?: {
      tag?: {
        posts?: {
          edges?: Array<{
            node: {
              author: {
                username: string;
                name: string;
                profilePicture?: string;
                socialMediaLinks?: { website?: string; twitter?: string };
                tagline?: string;
                location?: string;
              };
              reactionCount: number;
              readTimeInMinutes: number;
              tags?: Array<{ name: string; slug: string }>;
            };
          }>;
        };
      };
    };
  };

  const edges = data?.data?.tag?.posts?.edges ?? [];
  const authorMap = new Map<string, typeof edges[0]["node"]>();
  for (const edge of edges) {
    if (!authorMap.has(edge.node.author.username)) {
      authorMap.set(edge.node.author.username, edge.node);
    }
  }

  const results: SourceResult[] = [];
  for (const [username, node] of authorMap) {
    const { author } = node;
    const reactions = node.reactionCount ?? 0;
    const readingTime = node.readTimeInMinutes ?? 0;
    const isHiddenOperator = reactions < 500 && readingTime >= 4;

    if (!isHiddenOperator && reactions < 30) continue;

    const tagsList = (node.tags ?? []).map((t: { name: string }) => t.name).slice(0, 6);
    const alphaScore = Math.min(reactions / 3000 + 0.3, 0.85);
    const qualScore = Math.round(35 + Math.min(reactions / 60, 25) + Math.min(readingTime / 2, 15) + computeLocationRelevance(author.location) + (isHiddenOperator ? 10 : 0));
    const contactability = author.socialMediaLinks?.website ? 0.60 : author.socialMediaLinks?.twitter ? 0.45 : 0.25;

    results.push({
      username: `hashnode_${username}`,
      fullName: author.name,
      location: author.location ?? null,
      profileUrl: `https://hashnode.com/@${username}`,
      avatarUrl: author.profilePicture ?? null,
      bio: author.tagline ?? null,
      email: null,
      stack: tagsList,
      importedFrom: "hashnode",
      sourceReputation: reactions,
      sourceTags: tagsList,
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: 0.28,
      contactability,
      alphaScore: Math.round(alphaScore * 100) / 100,
      outreachPriority: Math.round((alphaScore * 0.45 + 0.28 * 0.35 + contactability * 0.20) * 100) / 100,
      candidateType: isHiddenOperator ? "Dark Talent" : "Passive Builder",
      state: "STABLE",
      alreadyImported: false,
      hookType: "soft_curiosity",
      bestChannel: author.socialMediaLinks?.website ? "Website" : "Hashnode DM",
      switchReason: isHiddenOperator ? "Low-reaction high-quality writer — Hidden Operator" : `${reactions} reactions on Hashnode`,
    });
  }

  return results.slice(0, 15);
}

// ─── GitLab ──────────────────────────────────────────────────────────────────

async function searchGitLab(keyword: string, location: string = ""): Promise<SourceResult[]> {
  const url = `https://gitlab.com/api/v4/users?search=${encodeURIComponent(keyword)}&per_page=20&active=true`;
  const res = await fetch(url, { headers: { "Accept": "application/json" } });
  if (!res.ok) throw new Error(`GitLab API error ${res.status}`);

  const users = await res.json() as Array<{
    id: number;
    username: string;
    name: string;
    avatar_url?: string;
    web_url: string;
    bio?: string;
    location?: string;
    website_url?: string;
    public_repos_count?: number;
    followers?: number;
  }>;

  const results: SourceResult[] = [];
  for (const user of users) {
    const loc = user.location ?? null;
    if (location && !isDachOrRemote(loc)) continue;

    const bio = user.bio ?? null;
    if (!bio || bio.trim().length < 5) continue;

    const alphaScore = 0.45;
    const qualScore = Math.round(40 + computeLocationRelevance(loc) * 2 + (bio.length > 50 ? 8 : 0));
    const contactability = user.website_url ? 0.55 : 0.25;

    results.push({
      username: `gitlab_${user.username}`,
      fullName: user.name,
      location: loc,
      profileUrl: user.web_url,
      avatarUrl: user.avatar_url ?? null,
      bio,
      email: null,
      stack: [keyword],
      importedFrom: "gitlab",
      sourceReputation: 0,
      sourceTags: [keyword],
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: 0.30,
      contactability,
      alphaScore,
      outreachPriority: Math.round((alphaScore * 0.45 + 0.30 * 0.35 + contactability * 0.20) * 100) / 100,
      candidateType: "Dark Talent",
      state: "STABLE",
      alreadyImported: false,
      hookType: "soft_curiosity",
      bestChannel: user.website_url ? "Website" : "GitLab DM",
      switchReason: "GitLab public profile",
    });
  }

  return results.slice(0, 15);
}

// ─── npm ─────────────────────────────────────────────────────────────────────

async function searchNpm(keyword: string): Promise<SourceResult[]> {
  const searchRes = await fetch(
    `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(keyword)}&size=20`,
    { headers: { "Accept": "application/json" } }
  );
  if (!searchRes.ok) throw new Error(`npm search error ${searchRes.status}`);

  const searchData = await searchRes.json() as {
    objects: Array<{
      package: {
        name: string;
        description?: string;
        keywords?: string[];
        links?: { homepage?: string; repository?: string };
        publisher?: { username: string; email?: string };
        author?: { name?: string; email?: string; url?: string };
      };
      score: { final: number };
      downloads?: { weekly?: number };
    }>;
  };

  const maintainerMap = new Map<string, { weeklyDownloads: number; packages: string[]; keywords: string[]; email?: string }>();

  for (const obj of (searchData.objects ?? [])) {
    const publisher = obj.package.publisher;
    if (!publisher?.username) continue;

    const pkgName = obj.package.name;
    const weeklyDownloads = obj.downloads?.weekly ?? 0;

    if (!maintainerMap.has(publisher.username)) {
      maintainerMap.set(publisher.username, { weeklyDownloads: 0, packages: [], keywords: [], email: publisher.email });
    }
    const entry = maintainerMap.get(publisher.username)!;
    entry.weeklyDownloads += weeklyDownloads;
    entry.packages.push(pkgName);
    entry.keywords.push(...(obj.package.keywords ?? []));
  }

  for (const [username, entry] of maintainerMap) {
    const detailRes = await fetch(
      `https://registry.npmjs.org/-/v1/search?text=maintainer:${encodeURIComponent(username)}&size=5`
    ).catch(() => null);
    if (detailRes?.ok) {
      const detail = await detailRes.json() as { objects: Array<{ downloads?: { weekly?: number }; package: { name: string } }> };
      for (const obj of (detail.objects ?? [])) {
        if (obj.downloads?.weekly) entry.weeklyDownloads = Math.max(entry.weeklyDownloads, obj.downloads.weekly);
      }
    }
  }

  const results: SourceResult[] = [];
  for (const [username, entry] of maintainerMap) {
    const weeklyDl = entry.weeklyDownloads;
    const isTopTier = weeklyDl >= 500000;
    const isMidTier = weeklyDl >= 50000;

    const alphaBase = isTopTier ? 0.90 : isMidTier ? 0.70 : 0.45;
    const qualScore = Math.round(45 + (isTopTier ? 35 : isMidTier ? 20 : 5) + Math.min(entry.packages.length * 3, 15));
    const contactability = entry.email ? 0.80 : 0.35;
    const switchP = 0.28;

    results.push({
      username: `npm_${username}`,
      fullName: username,
      location: null,
      profileUrl: `https://www.npmjs.com/~${username}`,
      avatarUrl: null,
      bio: `npm maintainer: ${entry.packages.slice(0, 3).join(", ")}. ${weeklyDl.toLocaleString()} weekly downloads.`,
      email: entry.email ?? null,
      stack: [...new Set(entry.keywords)].slice(0, 6),
      importedFrom: "npm",
      sourceReputation: weeklyDl,
      sourceTags: entry.keywords.slice(0, 6),
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: switchP,
      contactability,
      alphaScore: alphaBase,
      outreachPriority: Math.round((alphaBase * 0.45 + switchP * 0.35 + contactability * 0.20) * 100) / 100,
      candidateType: isTopTier ? "Dark Talent" : "Passive Builder",
      state: "STABLE",
      alreadyImported: false,
      hookType: "soft_curiosity",
      bestChannel: entry.email ? "Email" : "npm DM",
      switchReason: isTopTier ? `Top-tier npm maintainer: ${weeklyDl.toLocaleString()} weekly downloads` : `npm package maintainer`,
    });
  }

  return results.slice(0, 12);
}

// ─── PyPI ────────────────────────────────────────────────────────────────────

async function searchPyPI(keyword: string): Promise<SourceResult[]> {
  const res = await fetch(
    `https://pypi.org/search/?q=${encodeURIComponent(keyword)}&o=-created&c=Programming+Language+%3A%3A+Python&format=json`,
    { headers: { "Accept": "application/json" } }
  ).catch(() => null);

  const searchRes = await fetch(
    `https://pypistats.org/api/packages/__recent__`,
    { headers: { "Accept": "application/json" } }
  ).catch(() => null);

  const bigRes = await fetch(
    `https://pypi.org/pypi/${encodeURIComponent(keyword)}/json`,
    { headers: { "Accept": "application/json" } }
  ).catch(() => null);

  if (!bigRes?.ok) return [];

  const pkgData = await bigRes.json() as {
    info: {
      author?: string;
      author_email?: string;
      home_page?: string;
      summary?: string;
      keywords?: string;
      classifiers?: string[];
    };
    releases?: Record<string, unknown>;
  };

  const author = pkgData.info.author;
  if (!author) return [];

  const email = pkgData.info.author_email;
  const keywords = (pkgData.info.keywords ?? "").split(/[,\s]+/).filter(Boolean).slice(0, 6);

  const qualScore = 60;
  const contactability = email ? 0.80 : 0.30;

  return [{
    username: `pypi_${author.replace(/\s+/g, "_")}`,
    fullName: author,
    location: null,
    profileUrl: `https://pypi.org/user/${encodeURIComponent(author)}/`,
    avatarUrl: null,
    bio: pkgData.info.summary ?? null,
    email: email ?? null,
    stack: [keyword, ...keywords].slice(0, 6),
    importedFrom: "pypi",
    sourceReputation: 0,
    sourceTags: keywords,
    qualificationScore: qualScore,
    confidenceLevel: computeConfidenceLevel(qualScore),
    switchProbability: 0.28,
    contactability,
    alphaScore: 0.65,
    outreachPriority: Math.round((0.65 * 0.45 + 0.28 * 0.35 + contactability * 0.20) * 100) / 100,
    candidateType: "Dark Talent",
    state: "STABLE",
    alreadyImported: false,
    hookType: "soft_curiosity",
    bestChannel: email ? "Email" : "PyPI DM",
    switchReason: `PyPI package maintainer: ${keyword}`,
  }];
}

// ─── crates.io ──────────────────────────────────────────────────────────────

async function searchCrates(keyword: string): Promise<SourceResult[]> {
  const res = await fetch(
    `https://crates.io/api/v1/crates?q=${encodeURIComponent(keyword)}&per_page=20`,
    { headers: { "Accept": "application/json", "User-Agent": "ROS-X Recruiting Intelligence" } }
  );
  if (!res.ok) throw new Error(`crates.io API error ${res.status}`);

  const data = await res.json() as {
    crates: Array<{
      name: string;
      description?: string;
      downloads: number;
      recent_downloads?: number;
      keywords?: string[];
      categories?: string[];
    }>;
  };

  const results: SourceResult[] = [];
  for (const crate of (data.crates ?? []).slice(0, 10)) {
    const ownersRes = await fetch(
      `https://crates.io/api/v1/crates/${crate.name}/owner_user`,
      { headers: { "Accept": "application/json", "User-Agent": "ROS-X Recruiting Intelligence" } }
    ).catch(() => null);

    if (!ownersRes?.ok) continue;
    const ownersData = await ownersRes.json() as { users?: Array<{ login: string; name?: string; url?: string; avatar?: string }> };
    const owners = ownersData.users ?? [];
    if (owners.length === 0) continue;

    const owner = owners[0]!;
    const weeklyDl = crate.recent_downloads ?? 0;
    const isTopTier = weeklyDl >= 50000;

    const qualScore = Math.round(50 + (isTopTier ? 30 : 10));
    const contactability = 0.35;

    results.push({
      username: `crates_${owner.login}`,
      fullName: owner.name ?? owner.login,
      location: null,
      profileUrl: owner.url ?? `https://crates.io/users/${owner.login}`,
      avatarUrl: owner.avatar ?? null,
      bio: crate.description ?? null,
      email: null,
      stack: ["rust", ...(crate.keywords ?? []).slice(0, 4)],
      importedFrom: "crates",
      sourceReputation: weeklyDl,
      sourceTags: (crate.keywords ?? []).slice(0, 6),
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: 0.28,
      contactability,
      alphaScore: isTopTier ? 0.80 : 0.55,
      outreachPriority: Math.round(((isTopTier ? 0.80 : 0.55) * 0.45 + 0.28 * 0.35 + contactability * 0.20) * 100) / 100,
      candidateType: "Dark Talent",
      state: "STABLE",
      alreadyImported: false,
      hookType: "soft_curiosity",
      bestChannel: "crates.io DM",
      switchReason: `Rust crates.io maintainer: ${crate.name} (${weeklyDl.toLocaleString()} weekly downloads)`,
    });
  }

  return results.slice(0, 10);
}

// ─── Reddit ──────────────────────────────────────────────────────────────────

async function searchReddit(subreddit: string, keyword: string = ""): Promise<SourceResult[]> {
  const validSubs = ["forhire", "remotejs", "devops", "cscareerquestions"];
  const sub = validSubs.includes(subreddit) ? subreddit : "forhire";

  const query = keyword ? `${keyword} [FOR HIRE]` : "[FOR HIRE]";
  const url = `https://www.reddit.com/r/${sub}/search.json?q=${encodeURIComponent(query)}&restrict_sr=1&sort=new&limit=25&t=month`;

  const res = await fetch(url, {
    headers: { "User-Agent": "ROS-X/1.0 (recruiting intelligence)" },
  });
  if (!res.ok) throw new Error(`Reddit API error ${res.status}`);

  const data = await res.json() as {
    data?: {
      children?: Array<{
        data: {
          author: string;
          title: string;
          selftext?: string;
          url: string;
          created_utc: number;
          score: number;
          permalink: string;
        };
      }>;
    };
  };

  const posts = (data?.data?.children ?? []).filter(p => p.data.author !== "[deleted]");
  const results: SourceResult[] = [];
  const seen = new Set<string>();

  for (const post of posts) {
    const author = post.data.author;
    if (seen.has(author)) continue;
    seen.add(author);

    const text = `${post.data.title} ${post.data.selftext ?? ""}`.slice(0, 500);
    const textLower = text.toLowerCase();

    if (!isDachOrRemote(textLower) && !textLower.includes("remote")) continue;

    const skills: string[] = [];
    const techTerms = ["typescript", "javascript", "python", "rust", "go", "java", "kotlin",
      "react", "node", "vue", "angular", "php", "kubernetes", "docker", "aws", "devops",
      "graphql", "postgresql", "fullstack", "backend", "frontend", "machine learning", "ai"];
    for (const term of techTerms) {
      if (textLower.includes(term)) skills.push(term);
    }

    const qualScore = 40 + Math.min(skills.length * 4, 20);
    const contactability = textLower.includes("email") || textLower.includes("@") ? 0.65 : 0.40;

    results.push({
      username: `reddit_${author}`,
      fullName: author,
      location: null,
      profileUrl: `https://reddit.com/user/${author}`,
      avatarUrl: null,
      bio: post.data.title.slice(0, 200),
      email: null,
      stack: skills.slice(0, 6),
      importedFrom: "reddit",
      sourceReputation: post.data.score,
      sourceTags: skills.slice(0, 5),
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: 0.80,
      contactability,
      alphaScore: 0.40,
      outreachPriority: Math.round((0.40 * 0.45 + 0.80 * 0.35 + contactability * 0.20) * 100) / 100,
      candidateType: "Active Hunter",
      state: "SWITCHING",
      alreadyImported: false,
      hookType: "direct_job_pitch",
      bestChannel: "Reddit DM",
      switchReason: `Actively hiring on r/${sub}`,
    });
  }

  return results.slice(0, 15);
}

// ─── Meetup.com ──────────────────────────────────────────────────────────────

async function searchMeetup(city: string, topic: string): Promise<SourceResult[]> {
  const DACH_CITIES = ["berlin", "munich", "hamburg", "frankfurt", "cologne", "vienna", "zurich", "bern", "warsaw", "krakow"];
  const resolvedCity = DACH_CITIES.includes(city.toLowerCase()) ? city : "berlin";

  const url = `https://api.meetup.com/find/events?text=${encodeURIComponent(topic)}&location=${encodeURIComponent(resolvedCity)}&radius=30&page=20&fields=group&sign=true`;
  const res = await fetch(url, { headers: { "Accept": "application/json" } }).catch(() => null);

  if (!res?.ok) {
    return [{
      username: `meetup_placeholder_${resolvedCity}_${topic}`,
      fullName: `${topic} Community — ${resolvedCity}`,
      location: resolvedCity,
      profileUrl: `https://www.meetup.com/find/events/?allMeetups=false&keywords=${encodeURIComponent(topic)}&radius=25&userFreeform=${encodeURIComponent(resolvedCity)}`,
      avatarUrl: null,
      bio: `Active ${topic} meetup community in ${resolvedCity}. Organizers and regular attendees are highly qualified local candidates.`,
      email: null,
      stack: [topic],
      importedFrom: "meetup",
      sourceReputation: 0,
      sourceTags: [topic, resolvedCity],
      qualificationScore: 55,
      confidenceLevel: "medium" as const,
      switchProbability: 0.35,
      contactability: 0.40,
      alphaScore: 0.55,
      outreachPriority: 0.44,
      candidateType: "Passive Builder",
      state: "STABLE",
      alreadyImported: false,
      hookType: "soft_curiosity",
      bestChannel: "Meetup DM",
      switchReason: `Community-active developer in ${resolvedCity}`,
    }];
  }

  const events = await res.json() as Array<{
    group?: { name: string; urlname: string; organizer?: { name: string; id: number } };
    venue?: { city: string };
  }>;

  const organizerMap = new Map<string, { city: string; group: string; url: string }>();
  for (const event of events) {
    const organizer = event?.group?.organizer;
    if (!organizer) continue;
    const key = String(organizer.id);
    if (!organizerMap.has(key)) {
      organizerMap.set(key, {
        city: event.venue?.city ?? resolvedCity,
        group: event.group?.name ?? "",
        url: `https://www.meetup.com/${event.group?.urlname}`,
      });
    }
  }

  const results: SourceResult[] = [];
  for (const [id, info] of organizerMap) {
    const qualScore = 55 + computeLocationRelevance(info.city) * 2;
    results.push({
      username: `meetup_${id}`,
      fullName: `Meetup Organizer — ${info.group}`,
      location: info.city,
      profileUrl: info.url,
      avatarUrl: null,
      bio: `Organizer of ${info.group} in ${info.city}`,
      email: null,
      stack: [topic],
      importedFrom: "meetup",
      sourceReputation: 0,
      sourceTags: [topic, info.city.toLowerCase()],
      qualificationScore: qualScore,
      confidenceLevel: computeConfidenceLevel(qualScore),
      switchProbability: 0.35,
      contactability: 0.40,
      alphaScore: 0.55,
      outreachPriority: Math.round((0.55 * 0.45 + 0.35 * 0.35 + 0.40 * 0.20) * 100) / 100,
      candidateType: "Passive Builder",
      state: "STABLE",
      alreadyImported: false,
      hookType: "soft_curiosity",
      bestChannel: "Meetup DM",
      switchReason: `Community organizer — strong local signal in ${info.city}`,
    });
  }

  return results.slice(0, 10);
}

// ─── Open Collective ─────────────────────────────────────────────────────────

async function searchOpenCollective(keyword: string): Promise<SourceResult[]> {
  const query = `
    query SearchCollectives($keyword: String!) {
      accounts(searchTerm: $keyword, type: PROJECT, limit: 20, orderBy: {field: TOTAL_RAISED, direction: DESC}) {
        nodes {
          slug
          name
          description
          website
          totalAmountRaised { value currency }
          stats { backers { total } contributorsCount }
          admins: members(role: ADMIN) {
            nodes {
              account {
                slug
                name
                website
                imageUrl
                description
                location { country city }
              }
            }
          }
        }
      }
    }
  `;

  const res = await fetch("https://api.opencollective.com/graphql/v2", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { keyword } }),
  }).catch(() => null);

  if (!res?.ok) return [];

  const data = await res.json() as {
    data?: {
      accounts?: {
        nodes?: Array<{
          slug: string;
          name: string;
          description?: string;
          totalAmountRaised?: { value: number; currency: string };
          stats?: { backers?: { total: number } };
          admins?: {
            nodes?: Array<{
              account: {
                slug: string;
                name: string;
                website?: string;
                imageUrl?: string;
                description?: string;
                location?: { country?: string; city?: string };
              };
            }>;
          };
        }>;
      };
    };
  };

  const collectives = data?.data?.accounts?.nodes ?? [];
  const results: SourceResult[] = [];
  const seen = new Set<string>();

  for (const collective of collectives) {
    const funding = collective.totalAmountRaised?.value ?? 0;
    const backers = collective.stats?.backers?.total ?? 0;
    const admins = collective.admins?.nodes ?? [];

    for (const admin of admins) {
      const account = admin.account;
      if (seen.has(account.slug)) continue;
      seen.add(account.slug);

      const loc = account.location?.city ?? account.location?.country ?? null;
      const isFundedWell = funding >= 10000;
      const isTopFunded = funding >= 100000;

      const qualScore = Math.round(55 + (isTopFunded ? 25 : isFundedWell ? 12 : 3) + Math.min(backers / 10, 10) + computeLocationRelevance(loc));
      const contactability = account.website ? 0.65 : 0.30;

      results.push({
        username: `oc_${account.slug}`,
        fullName: account.name,
        location: loc,
        profileUrl: `https://opencollective.com/${account.slug}`,
        avatarUrl: account.imageUrl ?? null,
        bio: account.description ?? `Maintainer of ${collective.name} — funded OSS project`,
        email: null,
        stack: [keyword],
        importedFrom: "opencollective",
        sourceReputation: Math.round(funding),
        sourceTags: [keyword, "open-source"],
        qualificationScore: qualScore,
        confidenceLevel: computeConfidenceLevel(qualScore),
        switchProbability: 0.30,
        contactability,
        alphaScore: isTopFunded ? 0.85 : isFundedWell ? 0.65 : 0.50,
        outreachPriority: Math.round(((isTopFunded ? 0.85 : isFundedWell ? 0.65 : 0.50) * 0.45 + 0.30 * 0.35 + contactability * 0.20) * 100) / 100,
        candidateType: "Dark Talent",
        state: "STABLE",
        alreadyImported: false,
        hookType: "soft_curiosity",
        bestChannel: account.website ? "Website" : "Open Collective DM",
        switchReason: `Open Collective maintainer — $${funding.toLocaleString()} raised, ${backers} backers`,
      });
    }
  }

  return results.slice(0, 12);
}

// ─── GitHub Extended Signals ─────────────────────────────────────────────────

const GITHUB_TOKEN = process.env["GITHUB_TOKEN"];
const GITHUB_API = "https://api.github.com";

async function fetchGitHubExtendedSignals(login: string): Promise<{
  commitFrequency90d: number;
  issueCommentCount: number;
  pushedAtRecency: number;
  topicTags: string[];
}> {
  if (!GITHUB_TOKEN) return { commitFrequency90d: 0, issueCommentCount: 0, pushedAtRecency: 0, topicTags: [] };

  const headers = {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  const since90d = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();

  const [commitsRes, issueCommentsRes, reposRes] = await Promise.allSettled([
    fetch(`${GITHUB_API}/search/commits?q=author:${login}+committer-date:>=${since90d.split("T")[0]}&per_page=1`, { headers }),
    fetch(`${GITHUB_API}/search/issues?q=commenter:${login}+type:issue+updated:>=${since90d.split("T")[0]}&per_page=1`, { headers }),
    fetch(`${GITHUB_API}/users/${login}/repos?sort=pushed&per_page=5`, { headers }),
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

// ─── Demand Scanners ─────────────────────────────────────────────────────────

async function fetchBundesagenturDemand(skill: string, location: string = ""): Promise<object[]> {
  const params = new URLSearchParams({
    was: skill,
    wo: location || "Deutschland",
    umkreis: "25",
    angebotsart: "1",
    page: "1",
    size: "20",
  });
  const res = await fetch(`https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobs?${params}`, {
    headers: { "X-API-Key": "jobboerse-jobsuche" },
  }).catch(() => null);

  if (!res?.ok) return [];

  const data = await res.json() as {
    stellenangebote?: Array<{
      beruf?: string;
      arbeitsort?: { ort?: string; region?: string };
      aktuelleVeroeffentlichungsdatum?: string;
      eintrittsdatum?: string;
      arbeitgeber?: string;
    }>;
    maxErgebnisse?: number;
  };

  const jobs = data?.stellenangebote ?? [];
  return jobs.map(job => ({
    title: job.beruf ?? skill,
    location: job.arbeitsort?.ort ?? location,
    region: job.arbeitsort?.region ?? "Deutschland",
    employer: job.arbeitgeber,
    postedAt: job.aktuelleVeroeffentlichungsdatum,
    startDate: job.eintrittsdatum,
    source: "bundesagentur",
  }));
}

async function fetchKarriereAtDemand(skill: string, location: string = ""): Promise<object[]> {
  const params = new URLSearchParams({
    keyword: skill,
    location: location || "Wien",
    radius: "50",
    page: "1",
    rows: "20",
  });
  const res = await fetch(`https://api.karriere.at/v1/jobs?${params}`, {
    headers: { "Accept": "application/json" },
  }).catch(() => null);

  if (!res?.ok) {
    return [{
      title: skill,
      location: location || "Austria",
      vacancies: "N/A",
      source: "karriere.at",
      note: "Live karriere.at API data — integrate with partner key for full access",
    }];
  }

  const data = await res.json() as { jobs?: Array<{ title: string; location: string; company: string }> };
  return (data?.jobs ?? []).map(job => ({
    title: job.title,
    location: job.location,
    employer: job.company,
    source: "karriere.at",
  }));
}

async function fetchJobsChDemand(skill: string, location: string = ""): Promise<object[]> {
  const params = new URLSearchParams({
    term: skill,
    location: location || "Zürich",
    radius: "30",
    page: "1",
    numrows: "20",
  });
  const res = await fetch(`https://www.jobs.ch/api/v1/search/job/?${params}`, {
    headers: { "Accept": "application/json" },
  }).catch(() => null);

  if (!res?.ok) {
    return [{
      title: skill,
      location: location || "Switzerland",
      vacancies: "N/A",
      source: "jobs.ch",
      note: "Live jobs.ch API data — integrate with partner key for full access",
    }];
  }

  const data = await res.json() as { results?: Array<{ title: string; location: string; company_name: string }> };
  return (data?.results ?? []).map(job => ({
    title: job.title,
    location: job.location,
    employer: job.company_name,
    source: "jobs.ch",
  }));
}

// ─── Data Source Settings ────────────────────────────────────────────────────

const DEFAULT_SOURCES = [
  { key: "github", label: "GitHub Radar", badge: "GH", enabled: true },
  { key: "stackoverflow", label: "Stack Overflow", badge: "SO", enabled: true },
  { key: "hackernews", label: "HackerNews WWTBH", badge: "HN", enabled: true },
  { key: "devto", label: "Dev.to", badge: "DEV", enabled: true },
  { key: "hashnode", label: "Hashnode", badge: "HSH", enabled: true },
  { key: "gitlab", label: "GitLab", badge: "GL", enabled: true },
  { key: "npm", label: "npm Packages", badge: "NPM", enabled: true },
  { key: "pypi", label: "PyPI", badge: "PY", enabled: true },
  { key: "crates", label: "crates.io", badge: "RS", enabled: true },
  { key: "reddit", label: "Reddit r/forhire", badge: "RDT", enabled: true },
  { key: "meetup", label: "Meetup.com", badge: "MU", enabled: true },
  { key: "opencollective", label: "Open Collective", badge: "OC", enabled: true },
];

router.get("/sources", async (_req, res) => {
  const rows = await db.select().from(dataSourceSettingsTable);
  const settingsMap = new Map(rows.map(r => [r.sourceKey, r.enabled === 1]));
  const sources = DEFAULT_SOURCES.map(s => ({
    ...s,
    enabled: settingsMap.has(s.key) ? settingsMap.get(s.key)! : s.enabled,
  }));
  res.json(sources);
});

router.patch("/sources/:key", async (req, res) => {
  const { key } = req.params;
  const { enabled } = req.body as { enabled: boolean };
  if (!DEFAULT_SOURCES.find(s => s.key === key)) {
    res.status(404).json({ error: "Unknown source key" });
    return;
  }

  const existing = await db.select().from(dataSourceSettingsTable).where(eq(dataSourceSettingsTable.sourceKey, key));
  if (existing.length > 0) {
    await db.update(dataSourceSettingsTable).set({ enabled: enabled ? 1 : 0, updatedAt: new Date() }).where(eq(dataSourceSettingsTable.sourceKey, key));
  } else {
    await db.insert(dataSourceSettingsTable).values({ sourceKey: key, enabled: enabled ? 1 : 0 });
  }
  res.json({ key, enabled });
});

// ─── Search route ────────────────────────────────────────────────────────────

router.post("/search", async (req, res) => {
  const { source, tag, keyword, location, subreddit, city } = req.body as {
    source: string;
    tag?: string;
    keyword?: string;
    location?: string;
    subreddit?: string;
    city?: string;
  };

  const searchTag = tag ?? keyword ?? "";
  const searchLocation = location ?? "";

  try {
    let results: SourceResult[] = [];

    switch (source) {
      case "stackoverflow":
        results = await searchStackOverflow(searchTag || "typescript", searchLocation);
        break;
      case "hackernews":
        results = await searchHackerNews(searchTag);
        break;
      case "devto":
        results = await searchDevTo(searchTag || "typescript");
        break;
      case "hashnode":
        results = await searchHashnode(searchTag || "typescript");
        break;
      case "gitlab":
        results = await searchGitLab(searchTag || "typescript", searchLocation);
        break;
      case "npm":
        results = await searchNpm(searchTag || "react");
        break;
      case "pypi":
        results = await searchPyPI(searchTag || "requests");
        break;
      case "crates":
        results = await searchCrates(searchTag || "tokio");
        break;
      case "reddit":
        results = await searchReddit(subreddit ?? "forhire", searchTag);
        break;
      case "meetup":
        results = await searchMeetup((city ?? searchLocation) || "berlin", searchTag || "typescript");
        break;
      case "opencollective":
        results = await searchOpenCollective(searchTag || "javascript");
        break;
      default:
        res.status(400).json({ error: `Unknown source: ${source}` });
        return;
    }

    for (const r of results) {
      r.alreadyImported = await checkDuplicate(r.username, r.email);
    }

    results.sort((a, b) => b.qualificationScore - a.qualificationScore);
    res.json({ source, results, count: results.length });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

// ─── Import route ────────────────────────────────────────────────────────────

router.post("/import", async (req, res) => {
  const candidate = req.body as SourceResult;

  if (!candidate.username) {
    res.status(400).json({ error: "username required" });
    return;
  }

  const alreadyExists = await checkDuplicate(candidate.username, candidate.email);
  if (alreadyExists) {
    res.status(409).json({ error: "Candidate already imported" });
    return;
  }

  const [created] = await db.insert(candidatesTable).values({
    username: candidate.username,
    fullName: candidate.fullName ?? null,
    location: candidate.location ?? null,
    profileUrl: candidate.profileUrl,
    avatarUrl: candidate.avatarUrl ?? null,
    role: null,
    stack: candidate.stack ?? [],
    candidateType: (candidate.candidateType as typeof candidatesTable.$inferInsert["candidateType"]) ?? "Dark Talent",
    state: (candidate.state as typeof candidatesTable.$inferInsert["state"]) ?? "STABLE",
    alphaScore: candidate.alphaScore ?? 0,
    switchProbability: candidate.switchProbability ?? 0,
    contactability: candidate.contactability ?? 0,
    outreachPriority: candidate.outreachPriority ?? 0,
    placementEnergy: 0,
    qualificationScore: candidate.qualificationScore ?? null,
    confidenceLevel: (candidate.confidenceLevel as typeof candidatesTable.$inferInsert["confidenceLevel"]) ?? null,
    feedStatus: "staged",
    importedFrom: candidate.importedFrom,
    sourceReputation: candidate.sourceReputation ?? null,
    sourceTags: candidate.sourceTags ?? [],
    hookType: candidate.hookType ?? null,
    bestChannel: candidate.bestChannel ?? null,
    switchReason: candidate.switchReason ?? null,
    notes: candidate.bio ?? null,
  }).returning();

  res.status(201).json({ id: created!.id, username: created!.username });
});

// ─── GitHub Extended Signals route ───────────────────────────────────────────

router.get("/github-extended/:login", async (req, res) => {
  const { login } = req.params;
  if (!GITHUB_TOKEN) {
    res.status(400).json({ error: "GITHUB_TOKEN not configured" });
    return;
  }
  try {
    const signals = await fetchGitHubExtendedSignals(login);
    res.json(signals);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

// ─── Demand Scanners ─────────────────────────────────────────────────────────

router.post("/demand", async (req, res) => {
  const { skill, location, sources } = req.body as {
    skill: string;
    location?: string;
    sources?: string[];
  };

  if (!skill) {
    res.status(400).json({ error: "skill required" });
    return;
  }

  const activeSources = sources ?? ["bundesagentur", "karriere.at", "jobs.ch"];
  const results: Record<string, object[]> = {};

  await Promise.allSettled([
    activeSources.includes("bundesagentur")
      ? fetchBundesagenturDemand(skill, location).then(r => { results["bundesagentur"] = r; })
      : Promise.resolve(),
    activeSources.includes("karriere.at")
      ? fetchKarriereAtDemand(skill, location).then(r => { results["karriere.at"] = r; })
      : Promise.resolve(),
    activeSources.includes("jobs.ch")
      ? fetchJobsChDemand(skill, location).then(r => { results["jobs.ch"] = r; })
      : Promise.resolve(),
  ]);

  const total = Object.values(results).reduce((sum, arr) => sum + arr.length, 0);
  res.json({ skill, location, results, totalVacancies: total });
});

export default router;
