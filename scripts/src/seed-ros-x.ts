import { db, pool } from "@workspace/db";
import {
  candidatesTable,
  outcomesTable,
  candidateEventsTable,
  roleTemplatesTable,
} from "@workspace/db/schema";
import {
  jobsTable,
  candidateJobMatchesTable,
} from "@workspace/db/schema";
import {
  opportunitiesTable,
  companyTruthTable,
  reengagementSuggestionsTable,
} from "@workspace/db/schema";

function computeOutreachPriority(alpha: number, sw: number, contact: number): number {
  return Math.min((alpha * 0.45) + (sw * 0.35) + (contact * 0.20), 1.0);
}

function computePlacementEnergy(alpha: number, sw: number, contact: number, state: string): number {
  const stateMultiplier = state === "URGENT" ? 1.0 : state === "SWITCHING" ? 0.85 : state === "OPENING" ? 0.6 : 0.3;
  const identityGap = Math.max(0, alpha - (alpha * 0.7));
  const timing = stateMultiplier;
  return Math.min(Math.round((identityGap + sw * 0.5 + contact * 0.3) * timing * 100), 100);
}

const seedCandidates = [
  // --- Original 10 candidates ---
  {
    username: "kprzybylski",
    fullName: "Krzysztof Przybylski",
    location: "Warsaw, Poland",
    profileUrl: "https://github.com/kprzybylski",
    role: "Senior Fullstack Developer",
    stack: ["PHP", "TypeScript", "React", "Node.js", "Docker"],
    candidateType: "Freelance Contractor" as const,
    state: "SWITCHING" as const,
    alphaScore: 0.82,
    switchProbability: 0.78,
    contactability: 0.65,
    hookType: "distribution_fix",
    bestChannel: "GitHub DM",
    switchReason: "Freelance 8 months, under market rate, strong stack",
    feedStatus: "active" as const,
    qualificationScore: 0.81,
    activationScore: 0.76,
    priorityScore: 0.79,
    evidenceCount: 14,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Recent PHP 8 OSS contributions", "Docker-first mindset", "Freelance agility"],
  },
  {
    username: "m_hofmann_dev",
    fullName: "Marcus Hofmann",
    location: "Düsseldorf, Germany",
    profileUrl: "https://github.com/mhofmann",
    role: "DevOps Engineer",
    stack: ["Kubernetes", "Terraform", "AWS", "Python", "Helm"],
    candidateType: "Dark Talent" as const,
    state: "OPENING" as const,
    alphaScore: 0.76,
    switchProbability: 0.62,
    contactability: 0.55,
    hookType: "work_recognition",
    bestChannel: "GitHub DM",
    switchReason: "High activity spike last 30 days, no salary increase in 18 months",
    feedStatus: "active" as const,
    qualificationScore: 0.74,
    activationScore: 0.58,
    priorityScore: 0.67,
    evidenceCount: 9,
    confidenceLevel: "medium" as const,
    redFlagCount: 1,
    redFlags: ["Low LinkedIn presence"],
    positiveSignals: ["Helm chart library with 120 stars", "AWS SAA certified"],
  },
  {
    username: "anna_kowalczyk",
    fullName: "Anna Kowalczyk",
    location: "Kraków, Poland",
    profileUrl: "https://github.com/akowalczyk",
    role: "Senior Java Developer",
    stack: ["Java", "Spring Boot", "Kafka", "PostgreSQL", "Microservices"],
    candidateType: "Passive Builder" as const,
    state: "STABLE" as const,
    alphaScore: 0.71,
    switchProbability: 0.38,
    contactability: 0.48,
    hookType: "soft_curiosity",
    bestChannel: "LinkedIn",
    switchReason: "3 years same role, project completed last quarter",
    feedStatus: "staged" as const,
    qualificationScore: 0.69,
    activationScore: 0.41,
    priorityScore: 0.52,
    evidenceCount: 7,
    confidenceLevel: "medium" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Kafka OSS contributor", "Clean commit history", "Stable employment record"],
  },
  {
    username: "tbauer_frontend",
    fullName: "Tobias Bauer",
    location: "Berlin, Germany",
    profileUrl: "https://github.com/tbauer",
    role: "Senior Frontend Engineer",
    stack: ["React", "TypeScript", "Next.js", "GraphQL", "Storybook"],
    candidateType: "Upskilling Switcher" as const,
    state: "OPENING" as const,
    alphaScore: 0.68,
    switchProbability: 0.55,
    contactability: 0.72,
    hookType: "trajectory",
    bestChannel: "Email",
    switchReason: "Learning AI/ML integrations, new skills not utilized at current employer",
    feedStatus: "active" as const,
    qualificationScore: 0.66,
    activationScore: 0.62,
    priorityScore: 0.64,
    evidenceCount: 11,
    confidenceLevel: "medium" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Next.js 14 demo apps", "Active Twitter/X presence on frontend topics"],
  },
  {
    username: "piotr_wierzbicki",
    fullName: "Piotr Wierzbicki",
    location: "Wrocław, Poland",
    profileUrl: "https://github.com/pwierzbicki",
    role: "CTO / Tech Lead",
    stack: ["Node.js", "TypeScript", "AWS", "System Architecture", "React"],
    candidateType: "Prestige Seeker" as const,
    state: "URGENT" as const,
    alphaScore: 0.91,
    switchProbability: 0.85,
    contactability: 0.78,
    hookType: "gap_awareness",
    bestChannel: "Email",
    switchReason: "Startup just folded, actively looking, 45+ days out",
    feedStatus: "active" as const,
    qualificationScore: 0.90,
    activationScore: 0.88,
    priorityScore: 0.89,
    evidenceCount: 18,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Led 30-person eng team", "Scaled SaaS to 1M ARR", "Strong eng blog presence"],
  },
  {
    username: "sabine_mueller",
    fullName: "Sabine Müller",
    location: "Cologne, Germany",
    profileUrl: "https://github.com/smueller",
    role: "Senior PHP Developer",
    stack: ["PHP", "Symfony", "MySQL", "Redis", "REST APIs"],
    candidateType: "Security First" as const,
    state: "STABLE" as const,
    alphaScore: 0.63,
    switchProbability: 0.25,
    contactability: 0.42,
    hookType: "better_conditions",
    bestChannel: "LinkedIn",
    switchReason: "6 years same company, new manager joined recently",
    feedStatus: "staged" as const,
    qualificationScore: 0.61,
    activationScore: 0.28,
    priorityScore: 0.43,
    evidenceCount: 6,
    confidenceLevel: "low" as const,
    redFlagCount: 1,
    redFlags: ["Long tenure may indicate risk-aversion"],
    positiveSignals: ["Symfony certified", "MySQL performance tuning track record"],
  },
  {
    username: "luka_dimitrov",
    fullName: "Luka Dimitrov",
    location: "Sofia, Bulgaria",
    profileUrl: "https://github.com/ldimitrov",
    role: "Fullstack Developer",
    stack: ["Node.js", "React", "TypeScript", "MongoDB", "Express"],
    candidateType: "Freelance Contractor" as const,
    state: "URGENT" as const,
    alphaScore: 0.74,
    switchProbability: 0.88,
    contactability: 0.81,
    hookType: "remote_freedom",
    bestChannel: "Email",
    switchReason: "Freelance 3 months, no current contract, remote-ready",
    feedStatus: "active" as const,
    qualificationScore: 0.72,
    activationScore: 0.83,
    priorityScore: 0.77,
    evidenceCount: 12,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Open to remote EU contracts", "Fast responder on GitHub", "React Native side projects"],
  },
  {
    username: "claudia_reyes",
    fullName: "Claudia Reyes",
    location: "Barcelona, Spain",
    profileUrl: "https://github.com/creyes",
    role: "Data Engineer",
    stack: ["Python", "Spark", "dbt", "Snowflake", "Airflow"],
    candidateType: "Active Hunter" as const,
    state: "SWITCHING" as const,
    alphaScore: 0.79,
    switchProbability: 0.91,
    contactability: 0.88,
    hookType: "direct_job_pitch",
    bestChannel: "Email",
    switchReason: "Open to Work on LinkedIn, fast responder",
    feedStatus: "active" as const,
    qualificationScore: 0.78,
    activationScore: 0.89,
    priorityScore: 0.83,
    evidenceCount: 15,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["dbt community author", "Snowflake data hero badge", "Open to Work badge visible"],
  },
  {
    username: "jan_nielsen_dev",
    fullName: "Jan Nielsen",
    location: "Copenhagen, Denmark",
    profileUrl: "https://github.com/jnielsen",
    role: "Backend Engineer",
    stack: ["Go", "Kubernetes", "gRPC", "PostgreSQL", "Docker"],
    candidateType: "Dark Talent" as const,
    state: "OPENING" as const,
    alphaScore: 0.85,
    switchProbability: 0.52,
    contactability: 0.44,
    hookType: "work_recognition",
    bestChannel: "GitHub DM",
    switchReason: "High quality public repos, low visibility, no response to past recruiters",
    feedStatus: "staged" as const,
    qualificationScore: 0.84,
    activationScore: 0.50,
    priorityScore: 0.68,
    evidenceCount: 10,
    confidenceLevel: "medium" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["gRPC framework with 340 stars", "Kubernetes operator contributor"],
  },
  {
    username: "elena_vasquez",
    fullName: "Elena Vásquez",
    location: "Lisbon, Portugal",
    profileUrl: "https://github.com/evasquez",
    role: "ML Engineer",
    stack: ["Python", "PyTorch", "FastAPI", "MLflow", "Docker"],
    candidateType: "Upskilling Switcher" as const,
    state: "SWITCHING" as const,
    alphaScore: 0.88,
    switchProbability: 0.72,
    contactability: 0.68,
    hookType: "trajectory",
    bestChannel: "LinkedIn",
    switchReason: "Transitioning from backend to AI/ML, 18 months upskilling",
    feedStatus: "active" as const,
    qualificationScore: 0.87,
    activationScore: 0.74,
    priorityScore: 0.80,
    evidenceCount: 13,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["FastAPI production API with 500+ stars", "Published ML paper on arXiv"],
  },
  // --- 10 additional DACH-focused candidates ---
  {
    username: "felix_schneider_go",
    fullName: "Felix Schneider",
    location: "Munich, Germany",
    profileUrl: "https://github.com/fschneider",
    role: "Senior Go Engineer",
    stack: ["Go", "gRPC", "PostgreSQL", "Docker", "Redis"],
    candidateType: "Dark Talent" as const,
    state: "OPENING" as const,
    alphaScore: 0.83,
    switchProbability: 0.58,
    contactability: 0.50,
    hookType: "work_recognition",
    bestChannel: "GitHub DM",
    switchReason: "Quiet top performer, no recent promotion, new CTO joined 3 months ago",
    feedStatus: "active" as const,
    qualificationScore: 0.82,
    activationScore: 0.55,
    priorityScore: 0.70,
    evidenceCount: 11,
    confidenceLevel: "medium" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["go-cache library 600+ stars", "Contributed to Prometheus client_go"],
  },
  {
    username: "magdalena_nowak_ts",
    fullName: "Magdalena Nowak",
    location: "Gdańsk, Poland",
    profileUrl: "https://github.com/mnowak",
    role: "TypeScript Lead",
    stack: ["TypeScript", "Node.js", "NestJS", "PostgreSQL", "Redis"],
    candidateType: "Prestige Seeker" as const,
    state: "SWITCHING" as const,
    alphaScore: 0.87,
    switchProbability: 0.80,
    contactability: 0.74,
    hookType: "gap_awareness",
    bestChannel: "LinkedIn",
    switchReason: "Team lead role dissolved after reorg, now IC again",
    feedStatus: "active" as const,
    qualificationScore: 0.86,
    activationScore: 0.78,
    priorityScore: 0.82,
    evidenceCount: 16,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["NestJS plugin with 400 stars", "Tech lead for 12-person team previously", "Published TypeScript best-practices guide"],
  },
  {
    username: "stefan_vogel_php",
    fullName: "Stefan Vogel",
    location: "Hamburg, Germany",
    profileUrl: "https://github.com/svogel",
    role: "Senior PHP Developer",
    stack: ["PHP", "Laravel", "MySQL", "Vue.js", "Docker"],
    candidateType: "Security First" as const,
    state: "OPENING" as const,
    alphaScore: 0.65,
    switchProbability: 0.48,
    contactability: 0.56,
    hookType: "better_conditions",
    bestChannel: "LinkedIn",
    switchReason: "Recently passed over for senior architect role internally, replied 'not now' to last outreach",
    feedStatus: "parked" as const,
    qualificationScore: 0.64,
    activationScore: 0.46,
    priorityScore: 0.55,
    evidenceCount: 8,
    confidenceLevel: "medium" as const,
    redFlagCount: 1,
    redFlags: ["Intermittent GitHub activity"],
    positiveSignals: ["Laravel 10 migration author", "MySQL query optimization blog posts"],
  },
  {
    username: "hannes_bergmann",
    fullName: "Hannes Bergmann",
    location: "Vienna, Austria",
    profileUrl: "https://github.com/hbergmann",
    role: "Python ML Engineer",
    stack: ["Python", "scikit-learn", "FastAPI", "PostgreSQL", "Celery"],
    candidateType: "Upskilling Switcher" as const,
    state: "SWITCHING" as const,
    alphaScore: 0.84,
    switchProbability: 0.76,
    contactability: 0.70,
    hookType: "trajectory",
    bestChannel: "Email",
    switchReason: "MSc Thesis published on production ML, wants applied ML role",
    feedStatus: "active" as const,
    qualificationScore: 0.83,
    activationScore: 0.73,
    priorityScore: 0.79,
    evidenceCount: 14,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Kaggle Grandmaster rank", "FastAPI ML serving tutorial — 1.2k stars", "Two conference talks at PyConDE"],
  },
  {
    username: "radoslaw_kaczmarek",
    fullName: "Radosław Kaczmarek",
    location: "Poznań, Poland",
    profileUrl: "https://github.com/rkaczmarek",
    role: "DevOps / Platform Engineer",
    stack: ["Kubernetes", "ArgoCD", "Go", "Terraform", "Prometheus"],
    candidateType: "Passive Builder" as const,
    state: "STABLE" as const,
    alphaScore: 0.73,
    switchProbability: 0.35,
    contactability: 0.40,
    hookType: "soft_curiosity",
    bestChannel: "GitHub DM",
    switchReason: "Strong infra skills, stuck in ops treadmill, no growth path visible",
    feedStatus: "staged" as const,
    qualificationScore: 0.72,
    activationScore: 0.37,
    priorityScore: 0.53,
    evidenceCount: 8,
    confidenceLevel: "medium" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["ArgoCD custom controller", "Prometheus mixin library 280 stars"],
  },
  {
    username: "lisa_hartmann_react",
    fullName: "Lisa Hartmann",
    location: "Stuttgart, Germany",
    profileUrl: "https://github.com/lhartmann",
    role: "Senior Frontend Engineer",
    stack: ["React", "TypeScript", "Vite", "Tailwind CSS", "Storybook"],
    candidateType: "Active Hunter" as const,
    state: "URGENT" as const,
    alphaScore: 0.80,
    switchProbability: 0.92,
    contactability: 0.90,
    hookType: "direct_job_pitch",
    bestChannel: "Email",
    switchReason: "Laid off 3 weeks ago, portfolio updated, applying widely",
    feedStatus: "active" as const,
    qualificationScore: 0.79,
    activationScore: 0.90,
    priorityScore: 0.84,
    evidenceCount: 17,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Tailwind component library 900+ stars", "Open to Work badge active", "Fast email responder"],
  },
  {
    username: "jakub_wojcik_backend",
    fullName: "Jakub Wójcik",
    location: "Łódź, Poland",
    profileUrl: "https://github.com/jwojcik",
    role: "Backend Engineer",
    stack: ["Java", "Quarkus", "Kafka", "PostgreSQL", "Kubernetes"],
    candidateType: "Passive Builder" as const,
    state: "OPENING" as const,
    alphaScore: 0.69,
    switchProbability: 0.50,
    contactability: 0.45,
    hookType: "soft_curiosity",
    bestChannel: "LinkedIn",
    switchReason: "Tech stack stagnation, Quarkus skills not valued at current employer",
    feedStatus: "parked" as const,
    qualificationScore: 0.68,
    activationScore: 0.49,
    priorityScore: 0.58,
    evidenceCount: 7,
    confidenceLevel: "low" as const,
    redFlagCount: 1,
    redFlags: ["Replied to last outreach 6 weeks ago, then went cold"],
    positiveSignals: ["Quarkus native extension contributor", "Kafka consumer group rebalancing blog post"],
  },
  {
    username: "monika_braun_data",
    fullName: "Monika Braun",
    location: "Frankfurt, Germany",
    profileUrl: "https://github.com/mbraun",
    role: "Data Engineer",
    stack: ["Python", "dbt", "BigQuery", "Airflow", "Looker"],
    candidateType: "Upskilling Switcher" as const,
    state: "SWITCHING" as const,
    alphaScore: 0.77,
    switchProbability: 0.72,
    contactability: 0.66,
    hookType: "trajectory",
    bestChannel: "LinkedIn",
    switchReason: "Just completed Google Cloud Professional Data Engineer cert, wants data platform role",
    feedStatus: "active" as const,
    qualificationScore: 0.76,
    activationScore: 0.70,
    priorityScore: 0.73,
    evidenceCount: 12,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["GCP Professional Data Engineer certified", "dbt community blog author", "Airflow plugin for BigQuery 350 stars"],
  },
  {
    username: "christoph_huber_at",
    fullName: "Christoph Huber",
    location: "Graz, Austria",
    profileUrl: "https://github.com/chuber",
    role: "Fullstack Developer",
    stack: ["PHP", "Symfony", "Vue.js", "MySQL", "Docker"],
    candidateType: "Freelance Contractor" as const,
    state: "URGENT" as const,
    alphaScore: 0.72,
    switchProbability: 0.84,
    contactability: 0.79,
    hookType: "remote_freedom",
    bestChannel: "GitHub DM",
    switchReason: "Contract ending this month, actively seeking next engagement",
    feedStatus: "active" as const,
    qualificationScore: 0.71,
    activationScore: 0.82,
    priorityScore: 0.76,
    evidenceCount: 10,
    confidenceLevel: "high" as const,
    redFlagCount: 0,
    redFlags: [] as string[],
    positiveSignals: ["Symfony bundle with 500 stars", "Available from next week", "Remote-first work history"],
  },
  {
    username: "dominik_kowalski_go",
    fullName: "Dominik Kowalski",
    location: "Katowice, Poland",
    profileUrl: "https://github.com/dkowalski",
    role: "Go / Backend Engineer",
    stack: ["Go", "PostgreSQL", "NATS", "Docker", "Redis"],
    candidateType: "Dark Talent" as const,
    state: "STABLE" as const,
    alphaScore: 0.78,
    switchProbability: 0.40,
    contactability: 0.38,
    hookType: "work_recognition",
    bestChannel: "GitHub DM",
    switchReason: "Highly skilled but underexposed, no public speaking or blog presence",
    feedStatus: "parked" as const,
    qualificationScore: 0.77,
    activationScore: 0.41,
    priorityScore: 0.57,
    evidenceCount: 9,
    confidenceLevel: "low" as const,
    redFlagCount: 2,
    redFlags: ["No LinkedIn profile", "Previous outreach unanswered"],
    positiveSignals: ["NATS server plugin 420 stars", "Go standard library contributor (minor PR)"],
  },
];

const seedJobs = [
  {
    title: "Senior PHP Developer",
    company: "Celonis",
    location: "Munich, Germany",
    remoteType: "hybrid" as const,
    rawDescription: `We are looking for a Senior PHP Developer to join our process mining team in Munich. You will build and maintain high-performance backend services that power our enterprise SaaS platform. The ideal candidate has deep PHP expertise with Symfony or Laravel, experience with microservices, and is comfortable in a fast-paced scale-up environment.\n\nResponsibilities:\n- Design and implement RESTful APIs in PHP 8.x\n- Optimize MySQL/PostgreSQL queries for high-volume datasets\n- Collaborate with frontend teams on API contracts\n- Participate in code reviews and architectural discussions\n\nRequirements:\n- 5+ years PHP (Symfony preferred)\n- Strong SQL skills (MySQL or PostgreSQL)\n- Docker/Kubernetes experience\n- German B1 or English C1`,
    stackCore: ["PHP", "Symfony", "MySQL", "Docker", "Redis"],
    seniority: "senior" as const,
    urgencyScore: 0.82,
    realismScore: 0.88,
  },
  {
    title: "TypeScript Lead — Remote DACH",
    company: "Personio",
    location: "Remote (DACH)",
    remoteType: "remote" as const,
    rawDescription: `Personio is hiring a TypeScript Lead to own our developer platform services. You will define patterns, mentor engineers, and drive adoption of NestJS and GraphQL across our backend services. This is a fully remote role open to candidates in Germany, Austria, or Switzerland.\n\nResponsibilities:\n- Architect and implement TypeScript-first backend services\n- Define and enforce coding standards and review processes\n- Mentor 3-5 engineers on the platform team\n- Partner with product and data teams on API design\n\nRequirements:\n- 6+ years software engineering, 3+ in TypeScript\n- NestJS or similar Node.js framework\n- GraphQL API design experience\n- Team lead or staff-level experience preferred`,
    stackCore: ["TypeScript", "NestJS", "Node.js", "GraphQL", "PostgreSQL"],
    seniority: "staff" as const,
    urgencyScore: 0.75,
    realismScore: 0.85,
  },
  {
    title: "Python ML Engineer",
    company: "Scout24",
    location: "Berlin, Germany",
    remoteType: "hybrid" as const,
    rawDescription: `Scout24 is growing its ML platform team and looking for a Python ML Engineer to productionize machine learning models powering our real-estate recommendation engine. You will work end-to-end from data pipelines to model serving.\n\nResponsibilities:\n- Build and maintain MLflow-based model registry and serving infrastructure\n- Write production-grade Python services using FastAPI\n- Collaborate with data scientists to take models from notebook to production\n- Improve monitoring and observability for ML pipelines\n\nRequirements:\n- 4+ years Python, with at least 2 years in ML engineering\n- FastAPI or Flask for model serving\n- MLflow or similar experiment tracking\n- Docker and Kubernetes for deployment`,
    stackCore: ["Python", "FastAPI", "MLflow", "Docker", "PostgreSQL"],
    seniority: "senior" as const,
    urgencyScore: 0.78,
    realismScore: 0.90,
  },
  {
    title: "Go Backend Engineer — Platform",
    company: "Zalando",
    location: "Berlin, Germany",
    remoteType: "hybrid" as const,
    rawDescription: `Zalando's platform engineering team is looking for a Go Backend Engineer to work on internal developer tooling and infrastructure APIs. You will design high-throughput services that other engineering teams depend on daily.\n\nResponsibilities:\n- Build Go microservices with gRPC and REST interfaces\n- Contribute to our internal Kubernetes operator ecosystem\n- Improve observability with Prometheus and Jaeger\n- Participate in on-call rotation\n\nRequirements:\n- 4+ years Go\n- Kubernetes, Docker\n- gRPC or Protobuf experience\n- Strong PostgreSQL skills`,
    stackCore: ["Go", "gRPC", "Kubernetes", "PostgreSQL", "Prometheus"],
    seniority: "senior" as const,
    urgencyScore: 0.70,
    realismScore: 0.87,
  },
  {
    title: "Senior Frontend Engineer — React/TypeScript",
    company: "N26",
    location: "Berlin, Germany",
    remoteType: "hybrid" as const,
    rawDescription: `N26 is hiring a Senior Frontend Engineer to join our consumer banking product team. You will build high-quality, accessible React applications used by millions of customers across Europe.\n\nResponsibilities:\n- Develop and maintain React + TypeScript components in our design system\n- Drive performance improvements and Core Web Vitals optimization\n- Write unit and integration tests with Vitest and Playwright\n- Collaborate with product managers and designers in agile sprints\n\nRequirements:\n- 5+ years frontend engineering\n- React and TypeScript required\n- Next.js or Vite experience a plus\n- Accessibility (WCAG 2.1) awareness\n- Storybook experience preferred`,
    stackCore: ["React", "TypeScript", "Next.js", "Storybook", "Vite"],
    seniority: "senior" as const,
    urgencyScore: 0.85,
    realismScore: 0.91,
  },
];

async function seed() {
  console.log("Seeding ROS X candidates...");

  // =========================================================
  // PRE-FLIGHT: Apply data fixups for already-seeded records
  // =========================================================
  // Ensure stefan_vogel_php is parked (reengagement section targets parked candidates only)
  await pool.query(
    `UPDATE candidates SET feed_status = 'parked' WHERE username = 'stefan_vogel_php' AND feed_status != 'parked'`,
  );

  // Build a map of all existing candidates by username
  const allExisting = await db.select().from(candidatesTable);
  const existingByUsername = new Map(allExisting.map((c) => [c.username, c]));

  // Insert any seed candidates that are not yet in the DB
  const isFirstSeed = allExisting.length === 0;
  const newlyInserted: Array<{ id: number; username: string }> = [];

  for (const c of seedCandidates) {
    if (existingByUsername.has(c.username)) {
      continue;
    }
    const outreachPriority = computeOutreachPriority(c.alphaScore, c.switchProbability, c.contactability);
    const placementEnergy = computePlacementEnergy(c.alphaScore, c.switchProbability, c.contactability, c.state);
    const [row] = await db.insert(candidatesTable).values({
      ...c,
      outreachPriority,
      placementEnergy,
    }).returning();
    newlyInserted.push(row!);
    existingByUsername.set(c.username, row!);
    console.log(`  + ${c.username} (priority: ${outreachPriority.toFixed(2)}, PE: ${placementEnergy})`);
  }

  if (newlyInserted.length === 0 && isFirstSeed) {
    console.log("No candidates needed (first-seed already ran).");
  } else if (newlyInserted.length === 0) {
    console.log(`  All seed candidates already present (${allExisting.length} in DB). Skipping.`);
  } else {
    console.log(`  Inserted ${newlyInserted.length} new candidates.`);
  }

  // Seed initial 5 outcomes only on a clean database
  if (isFirstSeed && newlyInserted.length === seedCandidates.length) {
    const ordered = seedCandidates.map((c) => existingByUsername.get(c.username)!);
    const outcomes = [
      { candidateId: ordered[7]!.id, outcomeType: "interested" as const, channel: "Email", hookUsed: "direct_job_pitch" },
      { candidateId: ordered[4]!.id, outcomeType: "booked" as const, channel: "Email", hookUsed: "gap_awareness" },
      { candidateId: ordered[1]!.id, outcomeType: "no_reply" as const, channel: "GitHub DM", hookUsed: "work_recognition" },
      { candidateId: ordered[2]!.id, outcomeType: "not_now" as const, channel: "LinkedIn", hookUsed: "soft_curiosity" },
      { candidateId: ordered[0]!.id, outcomeType: "interested" as const, channel: "GitHub DM", hookUsed: "distribution_fix" },
    ];
    for (const o of outcomes) {
      await db.insert(outcomesTable).values(o);
      console.log(`  + outcome: ${o.outcomeType} for candidate ${o.candidateId}`);
    }
  }

  // =========================================================
  // DACH DEMO DATA — Role Templates (needed for outcome roleTemplateId refs)
  // =========================================================
  console.log("\nSeeding role templates...");
  const existingTemplates = await db.select().from(roleTemplatesTable);
  const templateByName = new Map(existingTemplates.map((t) => [t.name, t]));

  const seedTemplates = [
    {
      name: "Senior PHP Developer",
      mustHaveStack: ["PHP"],
      niceToHaveStack: ["Symfony", "Laravel", "MySQL", "Docker"],
      rejectTerms: [],
      minQualificationScore: 65,
      preferredLocations: ["Germany", "Austria", "Poland"],
      hookRecommendation: "distribution_fix",
      channelRecommendation: "GitHub DM",
    },
    {
      name: "TypeScript Lead",
      mustHaveStack: ["TypeScript", "Node.js"],
      niceToHaveStack: ["NestJS", "GraphQL", "PostgreSQL"],
      rejectTerms: [],
      minQualificationScore: 70,
      preferredLocations: ["Germany", "Austria", "Switzerland", "Poland"],
      hookRecommendation: "gap_awareness",
      channelRecommendation: "LinkedIn",
    },
    {
      name: "Python ML Engineer",
      mustHaveStack: ["Python"],
      niceToHaveStack: ["FastAPI", "MLflow", "PyTorch", "Docker"],
      rejectTerms: [],
      minQualificationScore: 70,
      preferredLocations: ["Germany", "Austria"],
      hookRecommendation: "trajectory",
      channelRecommendation: "LinkedIn",
    },
    {
      name: "Go Backend Engineer",
      mustHaveStack: ["Go"],
      niceToHaveStack: ["gRPC", "Kubernetes", "PostgreSQL", "Prometheus"],
      rejectTerms: [],
      minQualificationScore: 70,
      preferredLocations: ["Germany", "Poland"],
      hookRecommendation: "work_recognition",
      channelRecommendation: "GitHub DM",
    },
    {
      name: "Senior Frontend Engineer",
      mustHaveStack: ["React", "TypeScript"],
      niceToHaveStack: ["Next.js", "Storybook", "Vite", "Tailwind CSS"],
      rejectTerms: [],
      minQualificationScore: 65,
      preferredLocations: ["Germany"],
      hookRecommendation: "direct_job_pitch",
      channelRecommendation: "Email",
    },
  ];

  for (const t of seedTemplates) {
    if (!templateByName.has(t.name)) {
      const [row] = await db.insert(roleTemplatesTable).values(t).returning();
      templateByName.set(t.name, row!);
      console.log(`  + Role template: ${t.name}`);
    }
  }
  if (existingTemplates.length >= seedTemplates.length) {
    console.log(`  Role templates already seeded (${existingTemplates.length}). Skipping.`);
  }

  // Backfill roleTemplateId on already-seeded outcomes that are missing it
  await pool.query(`
    UPDATE outcomes o
    SET role_template_id = rt.id
    FROM candidates c, role_templates rt
    WHERE o.candidate_id = c.id
      AND o.role_template_id IS NULL
      AND (
        (c.username IN ('kprzybylski','sabine_mueller','stefan_vogel_php','christoph_huber_at','jakub_wojcik_backend')
          AND rt.name = 'Senior PHP Developer')
        OR (c.username IN ('magdalena_nowak_ts','piotr_wierzbicki','tbauer_frontend','luka_dimitrov')
          AND rt.name = 'TypeScript Lead')
        OR (c.username IN ('hannes_bergmann','elena_vasquez','claudia_reyes','monika_braun_data')
          AND rt.name = 'Python ML Engineer')
        OR (c.username IN ('felix_schneider_go','jan_nielsen_dev','dominik_kowalski_go')
          AND rt.name = 'Go Backend Engineer')
        OR (c.username IN ('lisa_hartmann_react')
          AND rt.name = 'Senior Frontend Engineer')
      )
  `);

  // =========================================================
  // DACH DEMO DATA — Jobs
  // =========================================================
  console.log("\nSeeding jobs...");
  const existingJobs = await db.select().from(jobsTable);
  // Build a stable map by title+company key for deterministic lookup
  const jobByKey = new Map(existingJobs.map((j) => [`${j.title}|${j.company}`, j]));

  for (const j of seedJobs) {
    const key = `${j.title}|${j.company}`;
    if (!jobByKey.has(key)) {
      const [row] = await db.insert(jobsTable).values(j).returning();
      jobByKey.set(key, row!);
      console.log(`  + Job: ${j.title} @ ${j.company}`);
    }
  }
  if (existingJobs.length >= seedJobs.length) {
    console.log(`  Jobs already seeded (${existingJobs.length}). Skipping.`);
  }

  // Stable job ID helpers keyed by title+company
  const jobId = (title: string, company: string): number => {
    const key = `${title}|${company}`;
    const j = jobByKey.get(key);
    if (!j) throw new Error(`Job not found: ${key}`);
    return j.id;
  };

  // Helper: find candidate by username (from the existingByUsername map)
  const byUsername = (username: string) => {
    const c = existingByUsername.get(username);
    if (!c) throw new Error(`Candidate not found: ${username}`);
    return c.id;
  };

  // =========================================================
  // DACH DEMO DATA — Candidate-Job Matches
  // =========================================================
  console.log("\nSeeding candidate-job matches...");
  const existingMatches = await db.select().from(candidateJobMatchesTable);

  if (existingMatches.length > 0) {
    console.log(`  Matches already seeded (${existingMatches.length}). Skipping.`);
  } else {
    const matchData = [
      // Senior PHP Developer @ Celonis (Munich)
      {
        jobId: jobId("Senior PHP Developer", "Celonis"),
        candidateId: byUsername("kprzybylski"),
        stackFit: 0.90, timingFit: 0.85, seniorityFit: 0.88, locationFit: 0.62,
        reachability: 0.65, closeProbability: 0.72, placementValue: 0.80, finalMatchScore: 0.80,
        whyMatch: ["PHP/TypeScript expert with Docker prod experience", "Actively switching — urgency alignment", "Freelance profile fits fast onboarding"],
        whyNot: ["Munich relocation required, currently Warsaw-based"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "distribution_fix",
        estimatedFee: 14000,
        expectedValue: 10080,
      },
      {
        jobId: jobId("Senior PHP Developer", "Celonis"),
        candidateId: byUsername("sabine_mueller"),
        stackFit: 0.92, timingFit: 0.28, seniorityFit: 0.85, locationFit: 0.75,
        reachability: 0.42, closeProbability: 0.38, placementValue: 0.65, finalMatchScore: 0.59,
        whyMatch: ["Symfony expert, MySQL depth matches job spec", "Germany-based, manageable commute"],
        whyNot: ["Low switch probability — security-first mindset", "Contactability below average"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "better_conditions",
        estimatedFee: 11000,
        expectedValue: 4180,
      },
      {
        jobId: jobId("Senior PHP Developer", "Celonis"),
        candidateId: byUsername("stefan_vogel_php"),
        stackFit: 0.87, timingFit: 0.48, seniorityFit: 0.80, locationFit: 0.70,
        reachability: 0.56, closeProbability: 0.50, placementValue: 0.70, finalMatchScore: 0.66,
        whyMatch: ["PHP/Laravel/MySQL stack overlap", "Recently passed over for promotion — window open"],
        whyNot: ["Intermittent activity may signal disengagement"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "better_conditions",
        estimatedFee: 12000,
        expectedValue: 6000,
      },
      {
        jobId: jobId("Senior PHP Developer", "Celonis"),
        candidateId: byUsername("christoph_huber_at"),
        stackFit: 0.88, timingFit: 0.84, seniorityFit: 0.78, locationFit: 0.65,
        reachability: 0.79, closeProbability: 0.74, placementValue: 0.78, finalMatchScore: 0.78,
        whyMatch: ["Symfony contractor, contract ending soon", "Highly reachable via GitHub DM", "Available immediately"],
        whyNot: ["Austria-based, prefers remote over Munich hybrid"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "remote_freedom",
        estimatedFee: 13000,
        expectedValue: 9620,
      },
      {
        jobId: jobId("Senior PHP Developer", "Celonis"),
        candidateId: byUsername("jakub_wojcik_backend"),
        stackFit: 0.65, timingFit: 0.50, seniorityFit: 0.72, locationFit: 0.55,
        reachability: 0.45, closeProbability: 0.40, placementValue: 0.58, finalMatchScore: 0.55,
        whyMatch: ["Java/PHP adjacent skills, Kafka exposure valuable", "Parked candidate — reengagement opportunity"],
        whyNot: ["Went cold after last outreach", "Primary stack is Java, not PHP"],
        recommendedAction: "PARK" as const,
        outreachHook: "soft_curiosity",
        estimatedFee: 10000,
        expectedValue: 4000,
      },
      // TypeScript Lead @ Personio (Remote DACH)
      {
        jobId: jobId("TypeScript Lead — Remote DACH", "Personio"),
        candidateId: byUsername("magdalena_nowak_ts"),
        stackFit: 0.95, timingFit: 0.80, seniorityFit: 0.92, locationFit: 0.95,
        reachability: 0.74, closeProbability: 0.82, placementValue: 0.90, finalMatchScore: 0.88,
        whyMatch: ["NestJS expert, published guide aligns with Personio stack", "Former team lead — staff level fit", "DACH-remote role matches her location (Gdańsk, remote-friendly)"],
        whyNot: ["High competition — strong profile will get multiple offers"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "gap_awareness",
        estimatedFee: 18000,
        expectedValue: 14760,
      },
      {
        jobId: jobId("TypeScript Lead — Remote DACH", "Personio"),
        candidateId: byUsername("piotr_wierzbicki"),
        stackFit: 0.88, timingFit: 0.85, seniorityFit: 0.95, locationFit: 0.90,
        reachability: 0.78, closeProbability: 0.84, placementValue: 0.92, finalMatchScore: 0.87,
        whyMatch: ["CTO/architect profile, TypeScript AWS depth", "Actively looking post-startup fold", "High urgency, high close probability"],
        whyNot: ["May target VP/CTO roles rather than staff IC"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "gap_awareness",
        estimatedFee: 20000,
        expectedValue: 16800,
      },
      {
        jobId: jobId("TypeScript Lead — Remote DACH", "Personio"),
        candidateId: byUsername("tbauer_frontend"),
        stackFit: 0.78, timingFit: 0.55, seniorityFit: 0.80, locationFit: 0.88,
        reachability: 0.72, closeProbability: 0.60, placementValue: 0.75, finalMatchScore: 0.71,
        whyMatch: ["TypeScript/Next.js aligned, Berlin-based remote fit", "Email reachable, responds quickly"],
        whyNot: ["Frontend-focused, backend NestJS experience limited"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "trajectory",
        estimatedFee: 15000,
        expectedValue: 9000,
      },
      {
        jobId: jobId("TypeScript Lead — Remote DACH", "Personio"),
        candidateId: byUsername("kprzybylski"),
        stackFit: 0.82, timingFit: 0.85, seniorityFit: 0.78, locationFit: 0.88,
        reachability: 0.65, closeProbability: 0.70, placementValue: 0.78, finalMatchScore: 0.76,
        whyMatch: ["TypeScript/Node.js fullstack", "DACH-remote eligible", "Actively switching"],
        whyNot: ["PHP more prominent than TypeScript in recent work"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "distribution_fix",
        estimatedFee: 15000,
        expectedValue: 10500,
      },
      {
        jobId: jobId("TypeScript Lead — Remote DACH", "Personio"),
        candidateId: byUsername("luka_dimitrov"),
        stackFit: 0.80, timingFit: 0.88, seniorityFit: 0.70, locationFit: 0.80,
        reachability: 0.81, closeProbability: 0.72, placementValue: 0.75, finalMatchScore: 0.75,
        whyMatch: ["Node.js/TypeScript stack, remote-ready", "Urgent, no current contract"],
        whyNot: ["Mid-level seniority, may not meet staff requirements"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "remote_freedom",
        estimatedFee: 14000,
        expectedValue: 10080,
      },
      // Python ML Engineer @ Scout24 (Berlin)
      {
        jobId: jobId("Python ML Engineer", "Scout24"),
        candidateId: byUsername("elena_vasquez"),
        stackFit: 0.92, timingFit: 0.72, seniorityFit: 0.88, locationFit: 0.70,
        reachability: 0.68, closeProbability: 0.76, placementValue: 0.85, finalMatchScore: 0.81,
        whyMatch: ["FastAPI + MLflow production experience", "Actively transitioning to ML roles", "Published arXiv paper signals research credibility"],
        whyNot: ["Lisbon-based, Berlin hybrid requires relocation or negotiation"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "trajectory",
        estimatedFee: 16000,
        expectedValue: 12160,
      },
      {
        jobId: jobId("Python ML Engineer", "Scout24"),
        candidateId: byUsername("hannes_bergmann"),
        stackFit: 0.90, timingFit: 0.76, seniorityFit: 0.85, locationFit: 0.78,
        reachability: 0.70, closeProbability: 0.78, placementValue: 0.86, finalMatchScore: 0.82,
        whyMatch: ["Python/FastAPI ML serving background", "Kaggle Grandmaster — elite signal", "Vienna-based, Berlin hybrid realistic"],
        whyNot: ["Academic background may prefer research over product"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "trajectory",
        estimatedFee: 16500,
        expectedValue: 12870,
      },
      {
        jobId: jobId("Python ML Engineer", "Scout24"),
        candidateId: byUsername("claudia_reyes"),
        stackFit: 0.72, timingFit: 0.91, seniorityFit: 0.75, locationFit: 0.65,
        reachability: 0.88, closeProbability: 0.78, placementValue: 0.75, finalMatchScore: 0.77,
        whyMatch: ["Active hunter, fast responder", "Python data stack aligned", "Open to Work — high urgency"],
        whyNot: ["Data engineering focus, less ML engineering depth"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "direct_job_pitch",
        estimatedFee: 14000,
        expectedValue: 10920,
      },
      {
        jobId: jobId("Python ML Engineer", "Scout24"),
        candidateId: byUsername("monika_braun_data"),
        stackFit: 0.70, timingFit: 0.72, seniorityFit: 0.72, locationFit: 0.85,
        reachability: 0.66, closeProbability: 0.65, placementValue: 0.72, finalMatchScore: 0.71,
        whyMatch: ["GCP data engineering certs", "Python/Airflow/BigQuery stack adjacent", "Frankfurt to Berlin feasible"],
        whyNot: ["ML engineering depth lower than FastAPI/MLflow specialists"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "trajectory",
        estimatedFee: 13000,
        expectedValue: 8450,
      },
      {
        jobId: jobId("Python ML Engineer", "Scout24"),
        candidateId: byUsername("radoslaw_kaczmarek"),
        stackFit: 0.55, timingFit: 0.35, seniorityFit: 0.65, locationFit: 0.72,
        reachability: 0.40, closeProbability: 0.35, placementValue: 0.55, finalMatchScore: 0.49,
        whyMatch: ["Go/infra skills complement ML platform infra", "Poznań-based, Berlin accessible"],
        whyNot: ["Ops profile, not ML engineer", "Low switch probability"],
        recommendedAction: "PARK" as const,
        outreachHook: "soft_curiosity",
        estimatedFee: 10000,
        expectedValue: 3500,
      },
      // Go Backend Engineer @ Zalando (Berlin)
      {
        jobId: jobId("Go Backend Engineer — Platform", "Zalando"),
        candidateId: byUsername("felix_schneider_go"),
        stackFit: 0.95, timingFit: 0.58, seniorityFit: 0.90, locationFit: 0.90,
        reachability: 0.50, closeProbability: 0.65, placementValue: 0.88, finalMatchScore: 0.76,
        whyMatch: ["Go expert, Prometheus contributor", "Munich to Berlin — DACH internal move realistic", "Dark talent — low competition if we reach first"],
        whyNot: ["Low contactability, GitHub DM only", "Not actively switching — patience required"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "work_recognition",
        estimatedFee: 16000,
        expectedValue: 10400,
      },
      {
        jobId: jobId("Go Backend Engineer — Platform", "Zalando"),
        candidateId: byUsername("jan_nielsen_dev"),
        stackFit: 0.93, timingFit: 0.52, seniorityFit: 0.88, locationFit: 0.72,
        reachability: 0.44, closeProbability: 0.55, placementValue: 0.84, finalMatchScore: 0.72,
        whyMatch: ["gRPC + PostgreSQL + Kubernetes exact match", "Copenhagen to Berlin — EU accessible"],
        whyNot: ["Past recruiters ignored, hard to reach"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "work_recognition",
        estimatedFee: 16000,
        expectedValue: 8800,
      },
      {
        jobId: jobId("Go Backend Engineer — Platform", "Zalando"),
        candidateId: byUsername("dominik_kowalski_go"),
        stackFit: 0.90, timingFit: 0.40, seniorityFit: 0.82, locationFit: 0.68,
        reachability: 0.38, closeProbability: 0.40, placementValue: 0.78, finalMatchScore: 0.62,
        whyMatch: ["Go/PostgreSQL/Redis stack perfect overlap", "NATS experience valuable for Zalando messaging"],
        whyNot: ["No LinkedIn, no prior response", "Parked — reengagement needed first"],
        recommendedAction: "PARK" as const,
        outreachHook: "work_recognition",
        estimatedFee: 15000,
        expectedValue: 6000,
      },
      {
        jobId: jobId("Go Backend Engineer — Platform", "Zalando"),
        candidateId: byUsername("radoslaw_kaczmarek"),
        stackFit: 0.82, timingFit: 0.35, seniorityFit: 0.75, locationFit: 0.70,
        reachability: 0.40, closeProbability: 0.38, placementValue: 0.72, finalMatchScore: 0.59,
        whyMatch: ["Kubernetes/ArgoCD ops depth, Go secondary skill", "Platform engineering alignment"],
        whyNot: ["Primarily infra/ops, not pure backend Go", "Low switch probability"],
        recommendedAction: "PARK" as const,
        outreachHook: "soft_curiosity",
        estimatedFee: 13000,
        expectedValue: 4940,
      },
      {
        jobId: jobId("Go Backend Engineer — Platform", "Zalando"),
        candidateId: byUsername("piotr_wierzbicki"),
        stackFit: 0.78, timingFit: 0.85, seniorityFit: 0.90, locationFit: 0.88,
        reachability: 0.78, closeProbability: 0.78, placementValue: 0.88, finalMatchScore: 0.83,
        whyMatch: ["Architect profile, Node+AWS scalability experience", "Urgent, open to senior backend platform roles"],
        whyNot: ["Go depth lower than dedicated Go engineers"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "gap_awareness",
        estimatedFee: 18000,
        expectedValue: 14040,
      },
      // Senior Frontend Engineer @ N26 (Berlin)
      {
        jobId: jobId("Senior Frontend Engineer — React/TypeScript", "N26"),
        candidateId: byUsername("lisa_hartmann_react"),
        stackFit: 0.95, timingFit: 0.92, seniorityFit: 0.90, locationFit: 0.92,
        reachability: 0.90, closeProbability: 0.88, placementValue: 0.90, finalMatchScore: 0.92,
        whyMatch: ["React/TypeScript/Tailwind/Storybook — exact stack", "Laid off 3 weeks ago, fast mover", "Stuttgart to Berlin hybrid realistic, email responsive"],
        whyNot: ["High demand candidate — act fast, competition likely"],
        recommendedAction: "CONTACT NOW" as const,
        outreachHook: "direct_job_pitch",
        estimatedFee: 16000,
        expectedValue: 14080,
      },
      {
        jobId: jobId("Senior Frontend Engineer — React/TypeScript", "N26"),
        candidateId: byUsername("tbauer_frontend"),
        stackFit: 0.90, timingFit: 0.55, seniorityFit: 0.85, locationFit: 0.95,
        reachability: 0.72, closeProbability: 0.65, placementValue: 0.82, finalMatchScore: 0.77,
        whyMatch: ["Next.js + TypeScript + Storybook match", "Berlin-based — ideal for hybrid role"],
        whyNot: ["Not actively switching, needs warming up"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "trajectory",
        estimatedFee: 15000,
        expectedValue: 9750,
      },
      {
        jobId: jobId("Senior Frontend Engineer — React/TypeScript", "N26"),
        candidateId: byUsername("magdalena_nowak_ts"),
        stackFit: 0.78, timingFit: 0.80, seniorityFit: 0.88, locationFit: 0.80,
        reachability: 0.74, closeProbability: 0.72, placementValue: 0.82, finalMatchScore: 0.78,
        whyMatch: ["TypeScript depth, team lead experience", "Gdańsk-remote to Berlin hybrid possible"],
        whyNot: ["Backend-focused, frontend React depth unclear"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "gap_awareness",
        estimatedFee: 16000,
        expectedValue: 11520,
      },
      {
        jobId: jobId("Senior Frontend Engineer — React/TypeScript", "N26"),
        candidateId: byUsername("kprzybylski"),
        stackFit: 0.80, timingFit: 0.85, seniorityFit: 0.82, locationFit: 0.62,
        reachability: 0.65, closeProbability: 0.68, placementValue: 0.76, finalMatchScore: 0.74,
        whyMatch: ["React/TypeScript fullstack, actively switching", "Reachable via GitHub DM"],
        whyNot: ["Warsaw-based, Berlin relocation cost may deter"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "distribution_fix",
        estimatedFee: 14000,
        expectedValue: 9520,
      },
      {
        jobId: jobId("Senior Frontend Engineer — React/TypeScript", "N26"),
        candidateId: byUsername("luka_dimitrov"),
        stackFit: 0.78, timingFit: 0.88, seniorityFit: 0.72, locationFit: 0.72,
        reachability: 0.81, closeProbability: 0.72, placementValue: 0.74, finalMatchScore: 0.75,
        whyMatch: ["React/TypeScript stack, urgent, highly reachable", "Remote-ready — EU timezone aligned"],
        whyNot: ["Sofia-based, N26 Berlin hybrid may require partial relocation"],
        recommendedAction: "WARM UP" as const,
        outreachHook: "remote_freedom",
        estimatedFee: 13000,
        expectedValue: 9360,
      },
    ];

    for (const m of matchData) {
      await db.insert(candidateJobMatchesTable).values(m);
    }
    console.log(`  + ${matchData.length} candidate-job matches inserted`);
  }

  // =========================================================
  // DACH DEMO DATA — Company Truth
  // =========================================================
  console.log("\nSeeding company truth...");
  const existingCompanyTruth = await db.select().from(companyTruthTable);

  if (existingCompanyTruth.length > 0) {
    console.log(`  Company truth already seeded (${existingCompanyTruth.length}). Skipping.`);
  } else {
    const companyTruthData = [
      {
        company: "Celonis",
        responseSpeedScore: 0.82,
        offerAcceptanceScore: 0.76,
        processQualityScore: 0.80,
        roleClarityScore: 0.85,
        candidateDropoffRisk: 0.18,
        freelancerFitScore: 0.55,
        silentHighPerformerFitScore: 0.72,
        underutilizedFreelancerFitScore: 0.65,
        averageTimeToDecision: 14,
        notes: "Fast process, clear role specs. Strong brand but on-site Munich requirement limits pool.",
      },
      {
        company: "Scout24",
        responseSpeedScore: 0.75,
        offerAcceptanceScore: 0.80,
        processQualityScore: 0.78,
        roleClarityScore: 0.82,
        candidateDropoffRisk: 0.22,
        freelancerFitScore: 0.48,
        silentHighPerformerFitScore: 0.80,
        underutilizedFreelancerFitScore: 0.60,
        averageTimeToDecision: 18,
        notes: "ML team growing fast. Good culture fit for data scientists. Slower offers than Zalando.",
      },
      {
        company: "Personio",
        responseSpeedScore: 0.88,
        offerAcceptanceScore: 0.84,
        processQualityScore: 0.85,
        roleClarityScore: 0.90,
        candidateDropoffRisk: 0.14,
        freelancerFitScore: 0.70,
        silentHighPerformerFitScore: 0.68,
        underutilizedFreelancerFitScore: 0.72,
        averageTimeToDecision: 10,
        notes: "Best-in-class process speed. Remote-first DACH. Strong offer conversion rate.",
      },
      {
        company: "Zalando",
        responseSpeedScore: 0.70,
        offerAcceptanceScore: 0.72,
        processQualityScore: 0.74,
        roleClarityScore: 0.76,
        candidateDropoffRisk: 0.28,
        freelancerFitScore: 0.42,
        silentHighPerformerFitScore: 0.85,
        underutilizedFreelancerFitScore: 0.55,
        averageTimeToDecision: 21,
        notes: "Strong platform engineering culture. Slower hiring process, multi-round technical interviews.",
      },
      {
        company: "N26",
        responseSpeedScore: 0.78,
        offerAcceptanceScore: 0.78,
        processQualityScore: 0.80,
        roleClarityScore: 0.84,
        candidateDropoffRisk: 0.20,
        freelancerFitScore: 0.52,
        silentHighPerformerFitScore: 0.74,
        underutilizedFreelancerFitScore: 0.68,
        averageTimeToDecision: 16,
        notes: "Fintech urgency drives fast hiring. Accessibility-conscious culture. Hybrid Berlin.",
      },
    ];

    for (const ct of companyTruthData) {
      await db.insert(companyTruthTable).values(ct);
      console.log(`  + Company truth: ${ct.company}`);
    }
  }

  // =========================================================
  // DACH DEMO DATA — Opportunities
  // =========================================================
  console.log("\nSeeding opportunities...");
  const existingOpportunities = await db.select().from(opportunitiesTable);

  if (existingOpportunities.length > 0) {
    console.log(`  Opportunities already seeded (${existingOpportunities.length}). Skipping.`);
  } else {
    const opportunityData = [
      {
        candidateId: byUsername("magdalena_nowak_ts"),
        company: "Personio",
        hookType: "gap_awareness",
        channel: "LinkedIn",
        matchFitScore: 0.92,
        timingReadinessScore: 0.80,
        closeProbabilityScore: 0.82,
        companyQualityScore: 0.88,
        reachabilityScore: 0.74,
        strategicValueScore: 0.90,
        opportunityScore: 0.85,
        estimatedFee: 18000,
        expectedValue: 15300,
        confidenceLevel: "high" as const,
        evidenceCount: 8,
        missingSignals: ["Salary expectation not confirmed"],
        whyNow: ["Just lost team lead role after reorg", "Personio remote role aligns perfectly", "NestJS stack is exact match"],
        counterEvidence: ["May target Berlin on-site for community"],
        decisionSentence: "Contact now — staff-level NestJS lead post-reorg with 80%+ close probability at Personio remote.",
        recommendedAction: "send_message" as const,
        decisionSource: "system_default" as const,
      },
      {
        candidateId: byUsername("piotr_wierzbicki"),
        company: "Personio",
        hookType: "gap_awareness",
        channel: "Email",
        matchFitScore: 0.88,
        timingReadinessScore: 0.85,
        closeProbabilityScore: 0.84,
        companyQualityScore: 0.88,
        reachabilityScore: 0.78,
        strategicValueScore: 0.92,
        opportunityScore: 0.87,
        estimatedFee: 20000,
        expectedValue: 16800,
        confidenceLevel: "high" as const,
        evidenceCount: 9,
        missingSignals: ["Confirm interest in IC vs leadership role"],
        whyNow: ["Startup folded 45 days ago", "Actively interviewing", "TypeScript + AWS depth = Personio engineering match"],
        counterEvidence: ["May hold out for CTO/VP role"],
        decisionSentence: "High urgency ex-CTO with TypeScript depth — Personio staff role could be landing spot before leadership search.",
        recommendedAction: "book_call" as const,
        decisionSource: "system_default" as const,
      },
      {
        candidateId: byUsername("lisa_hartmann_react"),
        company: "N26",
        hookType: "direct_job_pitch",
        channel: "Email",
        matchFitScore: 0.95,
        timingReadinessScore: 0.92,
        closeProbabilityScore: 0.88,
        companyQualityScore: 0.80,
        reachabilityScore: 0.90,
        strategicValueScore: 0.88,
        opportunityScore: 0.91,
        estimatedFee: 16000,
        expectedValue: 14080,
        confidenceLevel: "high" as const,
        evidenceCount: 10,
        missingSignals: [],
        whyNow: ["Laid off 3 weeks ago", "N26 exact stack match", "Actively applying — window closing fast"],
        counterEvidence: ["May receive competing Berlin offers"],
        decisionSentence: "Urgent — exact N26 stack match, laid off 3 weeks ago, reachable now. Send direct pitch today.",
        recommendedAction: "send_message" as const,
        decisionSource: "system_default" as const,
      },
      {
        candidateId: byUsername("hannes_bergmann"),
        company: "Scout24",
        hookType: "trajectory",
        channel: "Email",
        matchFitScore: 0.90,
        timingReadinessScore: 0.76,
        closeProbabilityScore: 0.78,
        companyQualityScore: 0.78,
        reachabilityScore: 0.70,
        strategicValueScore: 0.85,
        opportunityScore: 0.81,
        estimatedFee: 16500,
        expectedValue: 12870,
        confidenceLevel: "high" as const,
        evidenceCount: 7,
        missingSignals: ["Confirm willingness to relocate to Berlin"],
        whyNow: ["MSc thesis on production ML just published", "FastAPI/MLflow = Scout24 ML stack", "Kaggle Grandmaster adds rare signal quality"],
        counterEvidence: ["Academic background may prefer research-heavy environment"],
        decisionSentence: "Elite ML signal — Kaggle Grandmaster, FastAPI/MLflow match. Pitch Scout24 ML platform vision.",
        recommendedAction: "pitch_job" as const,
        decisionSource: "system_default" as const,
      },
      {
        candidateId: byUsername("felix_schneider_go"),
        company: "Zalando",
        hookType: "work_recognition",
        channel: "GitHub DM",
        matchFitScore: 0.95,
        timingReadinessScore: 0.58,
        closeProbabilityScore: 0.65,
        companyQualityScore: 0.76,
        reachabilityScore: 0.50,
        strategicValueScore: 0.88,
        opportunityScore: 0.74,
        estimatedFee: 16000,
        expectedValue: 10400,
        confidenceLevel: "medium" as const,
        evidenceCount: 6,
        missingSignals: ["Switch intention unclear", "Contactability low"],
        whyNow: ["New Zalando CTO publicly hiring Go engineers", "Felix's go-cache library aligns with Zalando platform needs", "No promotion in 18+ months at current employer"],
        counterEvidence: ["Stable at current role, low urgency"],
        decisionSentence: "Dark talent — exact Go stack, worth a personalised GitHub DM referencing his library before competition finds him.",
        recommendedAction: "warm_up" as const,
        decisionSource: "system_default" as const,
      },
      {
        candidateId: byUsername("kprzybylski"),
        company: "Celonis",
        hookType: "distribution_fix",
        channel: "GitHub DM",
        matchFitScore: 0.90,
        timingReadinessScore: 0.85,
        closeProbabilityScore: 0.72,
        companyQualityScore: 0.82,
        reachabilityScore: 0.65,
        strategicValueScore: 0.80,
        opportunityScore: 0.80,
        estimatedFee: 14000,
        expectedValue: 10080,
        confidenceLevel: "high" as const,
        evidenceCount: 8,
        missingSignals: ["Confirm Munich relocation willingness"],
        whyNow: ["Freelance 8 months, under market rate", "PHP/Symfony Celonis match", "Actively switching"],
        counterEvidence: ["Warsaw-based, Munich relocation required"],
        decisionSentence: "Strong PHP match + switching urgency. Celonis role fits if Munich hybrid acceptable — confirm via DM.",
        recommendedAction: "send_message" as const,
        decisionSource: "system_default" as const,
      },
      {
        candidateId: byUsername("christoph_huber_at"),
        company: "Celonis",
        hookType: "remote_freedom",
        channel: "GitHub DM",
        matchFitScore: 0.88,
        timingReadinessScore: 0.84,
        closeProbabilityScore: 0.74,
        companyQualityScore: 0.82,
        reachabilityScore: 0.79,
        strategicValueScore: 0.78,
        opportunityScore: 0.81,
        estimatedFee: 13000,
        expectedValue: 9620,
        confidenceLevel: "high" as const,
        evidenceCount: 7,
        missingSignals: ["Hybrid vs remote preference unclear"],
        whyNow: ["Contract ending this month", "Available immediately", "Symfony/PHP exact match"],
        counterEvidence: ["Prefers fully remote, Celonis Munich is hybrid"],
        decisionSentence: "Freelance contractor available now with Symfony/PHP exact match — outreach today before contract gap widens.",
        recommendedAction: "send_message" as const,
        decisionSource: "system_default" as const,
      },
      {
        candidateId: byUsername("monika_braun_data"),
        company: "Scout24",
        hookType: "trajectory",
        channel: "LinkedIn",
        matchFitScore: 0.70,
        timingReadinessScore: 0.72,
        closeProbabilityScore: 0.65,
        companyQualityScore: 0.78,
        reachabilityScore: 0.66,
        strategicValueScore: 0.72,
        opportunityScore: 0.71,
        estimatedFee: 13000,
        expectedValue: 8450,
        confidenceLevel: "medium" as const,
        evidenceCount: 5,
        missingSignals: ["ML engineering depth vs data engineering profile gap"],
        whyNow: ["Just got GCP cert — motivated to apply it", "Scout24 data platform growing", "Frankfurt to Berlin accessible"],
        counterEvidence: ["Data engineering profile, ML engineering role may be a stretch"],
        decisionSentence: "Warm approach — trajectory angle on her new GCP cert. Scout24 data team may value hybrid data/ML profile.",
        recommendedAction: "warm_up" as const,
        decisionSource: "system_default" as const,
      },
    ];

    for (const opp of opportunityData) {
      try {
        await db.insert(opportunitiesTable).values(opp);
        console.log(`  + Opportunity: ${opp.company} × candidate ${opp.candidateId}`);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes("unique")) {
          console.log(`  ~ Skipped duplicate opportunity: ${opp.company} × candidate ${opp.candidateId}`);
        } else {
          throw e;
        }
      }
    }
  }

  // =========================================================
  // DACH DEMO DATA — Extended Outcomes (15 total)
  // =========================================================
  console.log("\nSeeding extended outcomes...");
  const existingOutcomes = await db.select().from(outcomesTable);
  // Guard: seed extended outcomes only if the DACH-specific ones don't exist yet.
  // Use a candidate+outcomeType fingerprint: look for magdalena_nowak_ts "booked" outcome as seed marker.
  const magdalenaId = byUsername("magdalena_nowak_ts");
  const dachOutcomeSeedMarker = existingOutcomes.some(
    (o) => o.candidateId === magdalenaId && o.outcomeType === "booked",
  );

  if (dachOutcomeSeedMarker) {
    console.log(`  Extended outcomes already seeded (${existingOutcomes.length} total). Skipping.`);
  } else {
    const tId = (name: string) => templateByName.get(name)?.id ?? null;
    const additionalOutcomes = [
      {
        candidateId: byUsername("magdalena_nowak_ts"),
        outcomeType: "booked" as const,
        channel: "LinkedIn",
        hookUsed: "gap_awareness",
        roleTemplateId: tId("TypeScript Lead"),
        decisionSource: "system_default" as const,
        templateScoreDelta: 12,
        notes: "Booked intro call for Personio TypeScript Lead role",
      },
      {
        candidateId: byUsername("lisa_hartmann_react"),
        outcomeType: "interested" as const,
        channel: "Email",
        hookUsed: "direct_job_pitch",
        roleTemplateId: tId("Senior Frontend Engineer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: 15,
        notes: "Replied within 2h — very interested in N26 frontend role",
      },
      {
        candidateId: byUsername("hannes_bergmann"),
        outcomeType: "interested" as const,
        channel: "Email",
        hookUsed: "trajectory",
        roleTemplateId: tId("Python ML Engineer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: 10,
        notes: "Positive reply — wants to learn more about Scout24 ML team",
      },
      {
        candidateId: byUsername("felix_schneider_go"),
        outcomeType: "no_reply" as const,
        channel: "GitHub DM",
        hookUsed: "work_recognition",
        roleTemplateId: tId("Go Backend Engineer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: -3,
        notes: "First outreach unanswered — try again in 10 days",
      },
      {
        candidateId: byUsername("stefan_vogel_php"),
        outcomeType: "not_now" as const,
        channel: "LinkedIn",
        hookUsed: "better_conditions",
        roleTemplateId: tId("Senior PHP Developer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: -2,
        notes: "Replied 'not looking right now but keep me in mind'",
      },
      {
        candidateId: byUsername("christoph_huber_at"),
        outcomeType: "booked" as const,
        channel: "GitHub DM",
        hookUsed: "remote_freedom",
        roleTemplateId: tId("Senior PHP Developer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: 14,
        notes: "Call booked for tomorrow — Celonis PHP role",
      },
      {
        candidateId: byUsername("monika_braun_data"),
        outcomeType: "interested" as const,
        channel: "LinkedIn",
        hookUsed: "trajectory",
        roleTemplateId: tId("Python ML Engineer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: 8,
        notes: "Interested in Scout24 data platform, wants JD",
      },
      {
        candidateId: byUsername("jakub_wojcik_backend"),
        outcomeType: "rejected_by_candidate" as const,
        channel: "LinkedIn",
        hookUsed: "soft_curiosity",
        roleTemplateId: tId("Senior PHP Developer"),
        decisionSource: "operator_override" as const,
        templateScoreDelta: -5,
        notes: "Not interested — happy at current employer, stop outreach",
      },
      {
        candidateId: byUsername("dominik_kowalski_go"),
        outcomeType: "no_reply" as const,
        channel: "GitHub DM",
        hookUsed: "work_recognition",
        roleTemplateId: tId("Go Backend Engineer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: -4,
        notes: "No response on GitHub DM — parked for 30 days",
      },
      {
        candidateId: byUsername("tbauer_frontend"),
        outcomeType: "interested" as const,
        channel: "Email",
        hookUsed: "trajectory",
        roleTemplateId: tId("Senior Frontend Engineer"),
        decisionSource: "system_default" as const,
        templateScoreDelta: 9,
        notes: "Interested in N26 role, wants to know about remote flexibility",
      },
    ];

    for (const o of additionalOutcomes) {
      await db.insert(outcomesTable).values(o);
      console.log(`  + outcome: ${o.outcomeType} for candidate ${o.candidateId}`);
    }
  }

  // =========================================================
  // DACH DEMO DATA — Candidate Events (10)
  // =========================================================
  console.log("\nSeeding candidate events...");
  const existingEvents = await db.select().from(candidateEventsTable);

  if (existingEvents.length > 0) {
    console.log(`  Events already seeded (${existingEvents.length}). Skipping.`);
  } else {
    const eventData = [
      {
        candidateId: byUsername("magdalena_nowak_ts"),
        eventType: "promoted" as const,
        fromStatus: "staged",
        toStatus: "active",
        reason: "High-fit match for Personio TypeScript Lead role — promoted to active feed",
        metadata: { jobId: jobId("TypeScript Lead — Remote DACH", "Personio"), score: 0.88 },
      },
      {
        candidateId: byUsername("lisa_hartmann_react"),
        eventType: "outcome_logged" as const,
        fromStatus: "active",
        toStatus: "active",
        reason: "Positive reply received for N26 frontend outreach",
        metadata: { outcomeType: "interested", channel: "Email" },
      },
      {
        candidateId: byUsername("piotr_wierzbicki"),
        eventType: "state_changed" as const,
        fromStatus: "SWITCHING",
        toStatus: "URGENT",
        reason: "Startup folded — urgency escalated based on market signal",
        metadata: { trigger: "startup_fold", daysOut: 45 },
      },
      {
        candidateId: byUsername("jakub_wojcik_backend"),
        eventType: "parked" as const,
        fromStatus: "active",
        toStatus: "parked",
        reason: "Went cold after initial reply — parked for 45 days",
        metadata: { lastReply: "6 weeks ago" },
      },
      {
        candidateId: byUsername("dominik_kowalski_go"),
        eventType: "parked" as const,
        fromStatus: "staged",
        toStatus: "parked",
        reason: "No response to GitHub DM — low contactability confirmed",
        metadata: { attempts: 1 },
      },
      {
        candidateId: byUsername("hannes_bergmann"),
        eventType: "promoted" as const,
        fromStatus: "staged",
        toStatus: "active",
        reason: "Kaggle Grandmaster + FastAPI/MLflow — elevated to priority for Scout24",
        metadata: { jobId: jobId("Python ML Engineer", "Scout24"), score: 0.82 },
      },
      {
        candidateId: byUsername("felix_schneider_go"),
        eventType: "contacted" as const,
        fromStatus: "active",
        toStatus: "active",
        reason: "Work recognition DM sent referencing go-cache library",
        metadata: { channel: "GitHub DM", hookType: "work_recognition" },
      },
      {
        candidateId: byUsername("christoph_huber_at"),
        eventType: "outcome_logged" as const,
        fromStatus: "active",
        toStatus: "active",
        reason: "Call booked for Celonis PHP role — very interested",
        metadata: { outcomeType: "booked", company: "Celonis" },
      },
      {
        candidateId: byUsername("anna_kowalczyk"),
        eventType: "note_updated" as const,
        fromStatus: "staged",
        toStatus: "staged",
        reason: "Added note: Kafka project completed, window may open Q2",
        metadata: { note: "Check in again Q2 after project handover" },
      },
      {
        candidateId: byUsername("sabine_mueller"),
        eventType: "state_changed" as const,
        fromStatus: "STABLE",
        toStatus: "OPENING",
        reason: "New manager joined — stability signal dropped, watch for 30 days",
        metadata: { trigger: "manager_change" },
      },
    ];

    for (const ev of eventData) {
      await db.insert(candidateEventsTable).values(ev);
      console.log(`  + event: ${ev.eventType} for candidate ${ev.candidateId}`);
    }
  }

  // =========================================================
  // DACH DEMO DATA — Reengagement Suggestions (3)
  // =========================================================
  console.log("\nSeeding reengagement suggestions...");
  const existingReengagement = await db.select().from(reengagementSuggestionsTable);

  if (existingReengagement.length > 0) {
    console.log(`  Reengagement suggestions already seeded (${existingReengagement.length}). Skipping.`);
  } else {
    const reengagementData = [
      {
        candidateId: byUsername("jakub_wojcik_backend"),
        suggestedHook: "We have a new Quarkus/Kafka role that wasn't available 6 weeks ago — worth 30 seconds?",
        suggestedChannel: "LinkedIn",
        triggerReason: "Parked after cold reply — Quarkus role now available that directly addresses his stated skills gap",
        urgencyLevel: "medium",
        confidenceLevel: "medium" as const,
      },
      {
        candidateId: byUsername("dominik_kowalski_go"),
        suggestedHook: "Your NATS plugin is exactly what Zalando's platform team needs — I'd love to show you the spec.",
        suggestedChannel: "GitHub DM",
        triggerReason: "No response to first DM — try again with specific project reference (NATS plugin) + named company",
        urgencyLevel: "low",
        confidenceLevel: "low" as const,
      },
      {
        candidateId: byUsername("stefan_vogel_php"),
        suggestedHook: "Celonis just opened a remote-friendly PHP architect track — might change your 'not now'.",
        suggestedChannel: "LinkedIn",
        triggerReason: "Replied 'not now' 3 weeks ago — new remote option at Celonis may shift his position",
        urgencyLevel: "medium",
        confidenceLevel: "medium" as const,
      },
    ];

    for (const r of reengagementData) {
      await db.insert(reengagementSuggestionsTable).values(r);
      console.log(`  + reengagement suggestion for candidate ${r.candidateId}`);
    }
  }

  console.log("\nSeed complete!");
  process.exit(0);
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
