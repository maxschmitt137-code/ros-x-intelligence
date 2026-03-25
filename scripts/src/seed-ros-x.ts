import { db } from "@workspace/db";
import { candidatesTable, outcomesTable } from "@workspace/db/schema";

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
  },
];

async function seed() {
  console.log("Seeding ROS X candidates...");

  const existing = await db.select().from(candidatesTable);
  if (existing.length > 0) {
    console.log(`Database already has ${existing.length} candidates. Skipping seed.`);
    process.exit(0);
  }

  const inserted = [];
  for (const c of seedCandidates) {
    const outreachPriority = computeOutreachPriority(c.alphaScore, c.switchProbability, c.contactability);
    const placementEnergy = computePlacementEnergy(c.alphaScore, c.switchProbability, c.contactability, c.state);
    const [row] = await db.insert(candidatesTable).values({
      ...c,
      outreachPriority,
      placementEnergy,
    }).returning();
    inserted.push(row);
    console.log(`  + ${c.username} (priority: ${outreachPriority.toFixed(2)}, PE: ${placementEnergy})`);
  }

  const outcomes = [
    { candidateId: inserted[7]!.id, outcomeType: "interested" as const, channel: "Email", hookUsed: "direct_job_pitch" },
    { candidateId: inserted[4]!.id, outcomeType: "booked" as const, channel: "Email", hookUsed: "gap_awareness" },
    { candidateId: inserted[1]!.id, outcomeType: "no_reply" as const, channel: "GitHub DM", hookUsed: "work_recognition" },
    { candidateId: inserted[2]!.id, outcomeType: "not_now" as const, channel: "LinkedIn", hookUsed: "soft_curiosity" },
    { candidateId: inserted[0]!.id, outcomeType: "interested" as const, channel: "GitHub DM", hookUsed: "distribution_fix" },
  ];
  for (const o of outcomes) {
    await db.insert(outcomesTable).values(o);
    console.log(`  + outcome: ${o.outcomeType} for candidate ${o.candidateId}`);
  }

  console.log("Seed complete!");
  process.exit(0);
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
