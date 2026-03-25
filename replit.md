# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## GitHub Repository

The codebase is mirrored to GitHub at: https://github.com/maxschmitt137-code/ros-x (private)

### Last Push Log (Task #12 — 2026-03-25)

- Command: `git push github master --force-with-lease`
- Result: SUCCESS — new `master` branch created on remote
- Local master SHA: `bd3754b95205fc11b4b8679e7c56e62f4814ec83`
- Remote master SHA: `bd3754b95205fc11b4b8679e7c56e62f4814ec83` (verified via `git ls-remote github master`)
- Commits included: Tasks #5, #6, #8, #9 (all merged tasks up to this point)

```
# git push github master --force-with-lease
Writing objects: 100% (278/278)
To https://github.com/maxschmitt137-code/ros-x.git
 * [new branch]      master -> master

# git ls-remote github master
bd3754b95205fc11b4b8679e7c56e62f4814ec83  refs/heads/master

# git rev-parse master
bd3754b95205fc11b4b8679e7c56e62f4814ec83
```

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Structure

```text
artifacts-monorepo/
├── artifacts/              # Deployable applications
│   └── api-server/         # Express API server
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts (single workspace package)
│   └── src/                # Individual .ts scripts, run via `pnpm --filter @workspace/scripts run <script>`
├── pnpm-workspace.yaml     # pnpm workspace (artifacts/*, lib/*, lib/integrations/*, scripts)
├── tsconfig.base.json      # Shared TS options (composite, bundler resolution, es2022)
├── tsconfig.json           # Root TS project references
└── package.json            # Root package with hoisted devDeps
```

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references. This means:

- **Always typecheck from the root** — run `pnpm run typecheck` (which runs `tsc --build --emitDeclarationOnly`). This builds the full dependency graph so that cross-package imports resolve correctly. Running `tsc` inside a single package will fail if its dependencies haven't been built yet.
- **`emitDeclarationOnly`** — we only emit `.d.ts` files during typecheck; actual JS bundling is handled by esbuild/tsx/vite...etc, not `tsc`.
- **Project references** — when package A depends on package B, A's `tsconfig.json` must list B in its `references` array. `tsc --build` uses this to determine build order and skip up-to-date packages.

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages that define it
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## ROS X — Recruiting Intelligence Platform

### Overview
ROS X is a full-stack recruiting intelligence system. Dark-mode dashboard with pages: Feed, Pipeline, Scout, Roles, Inbox, Opportunities, Intel.

### Key Concepts
- **Placement Energy (PE)**: Score 0-100 measuring a candidate's likelihood to move
- **Outreach Priority**: alpha×0.45 + switch×0.35 + contact×0.20
- **Candidate States**: STABLE → OPENING → SWITCHING → URGENT
- **7 Candidate Archetypes**: Active Hunter, Dark Talent, Passive Builder, Freelance Contractor, Upskilling Switcher, Prestige Seeker, Security First

### Live Features
- **Decision Feed (Next Best Action Engine v1)**: Replaces the old Intelligence Feed. Computes `action_ev = success_prob × placement_value − friction_cost − risk_penalty` for each active candidate × action type pair. Serves the top 7 highest-EV actions per day, ranked strictly by EV. Applies hard constraints (cooldown, do-not-contact, ghosting risk, company dedup max 2). Action types: first_touch, follow_up, re_engage, address_objection, push_to_close. Each card shows: candidate avatar, name+role, action badge (color-coded), channel badge, EV bar, reason chip, Write Message CTA. Done logs outcome, Skip logs reason with feedback to nba_events table. Follow-up cadence enforcement: Day 3, Day 10, Day 17 entries created in contact_schedule. API: GET /api/intel/decision-feed, POST /api/intel/decision-feed/act, POST /api/intel/decision-feed/skip.
- **AI Outreach Generator v2**: Context-aware message generation. POST /api/outreach/generate (accepts optional opportunityId and jobId) — uses structured chain-of-thought prompting (signals → hook selection → message → self-critique). Injects opportunity context (decisionSentence, whyNow, opportunityScore) and job context (title, stackCore, urgencyScore) when provided. GET /api/outreach/best-hook — pre-flight hook recommendation from hook×channel matrix. UI shows "Recommended: [hook]" chip before generation and "Why this message?" collapsible panel after generation (shows selected hook, signals used, confidence level). Model: gpt-4o-mini. German-aware for DE/AT/CH locations. Now injects 3-level knowledge context (hard context / proven patterns / caution layer) from Knowledge OS.
- **GitHub Radar (Scout tab)**: 5 search buckets × 6 queries each. Live search → scoring → one-click import. Custom query support.
- **Pipeline**: Kanban-style view by state.
- **Opportunities Router**: Decision engine for who to contact today, for which role, at which company, via which channel.
- **Company Truth Layer**: Per-company behavioral intelligence (response speed, offer acceptance, dropoff risk, SHP/freelancer fit).
- **Reanimation Engine**: Auto-generates reengagement suggestions for parked/no-reply candidates.
- **Intel**: Aggregated stats including Top EV Opportunities, Company Truth Leaderboard, Reengagement stats.
- **Knowledge OS (v2)**: Full Learning Operating System. 4-layer architecture: knowledge_sources (trust tier), knowledge_entries (scored+validated), knowledge_patterns (decay system), knowledge_feedback (hypothesis format). Features: staged ingestion pipeline (upload→extract→chunk→AI→dedup→draft), confidence decay system, source hierarchy enforcement (T1 > T2 > T3 > T4), relevance-based injection (filter-then-rank), human review mode (drafts require approval), failure_pattern first-class citizens, auto-learning from every outcome. Intelligence Console UI: 5 tabs (All Entries / Patterns / Auto-learned / Top Performing / Needs Review), live metrics header, per-card confidence bars, strength bars, decay indicators. Traceability in CandidateProfile Outreach tab: "Knowledge Influence" panel shows which patterns influenced each outreach generation.

### API Routes
- `GET/POST /api/candidates` — CRUD + scoring engine
- `POST /api/outreach/generate` — AI message generation v2 (accepts optional opportunityId, jobId; returns selectedHook, hookRationale, contextUsed, confidenceLevel)
- `GET /api/outreach/best-hook` — pre-flight hook recommendation from hook×channel matrix
- `POST /api/github-search/run` — live GitHub search + scoring (with Extended Signals: 90d commit freq, issue comments, repo topics, push recency)
- `POST /api/github-search/import` — import GitHub profile as candidate (stores `importedFrom: "github"`)
- `GET /api/github-search/buckets` — list search buckets
- `POST /api/multi-source/search` — search across 11 alternative sources (stackoverflow, hackernews, devto, hashnode, gitlab, npm, pypi, cratesio, reddit, meetup, opencollective)
- `POST /api/multi-source/import` — import a multi-source candidate (stores importedFrom, sourceReputation, sourceTags)
- `GET /api/multi-source/sources` — list all 12 sources with enabled/disabled status
- `PATCH /api/multi-source/sources/:key` — enable/disable a source (persisted in `data_source_settings` table)
- `GET /api/multi-source/demand` — DACH job demand scanners (Bundesagentur live API, karriere.at/jobs.ch stubs)
- `GET /api/intel/stats` — aggregated stats
- `POST /api/outcomes` — log outreach outcome
- `GET /api/knowledge` — list all knowledge entries
- `POST /api/knowledge` — ingest text, extract structured insights via OpenAI, save as knowledge entry

### AI Integration
- Uses Replit AI Integrations (OpenAI proxy) — no API key required
- Env vars: `AI_INTEGRATIONS_OPENAI_BASE_URL`, `AI_INTEGRATIONS_OPENAI_API_KEY`
- Model: `gpt-4o-mini` for outreach generation (upgraded from gpt-5-mini in v2)
- Token limit: 1024 (`max_completion_tokens`) for outreach generation (faster, under 5s)

### Database
- `candidates` table: all scoring fields, state, stack, type, hookType, bestChannel, switchReason; includes `reply_prob`, `interest_prob`, `placement_prob` (3-layer PE v2 scores, 0–100 integers); includes `imported_from` (source key), `source_reputation` (e.g. npm weekly downloads), `source_tags` (JSON array)
- `data_source_settings` table: per-source enable/disable toggle persistence (key, enabled, updatedAt)
- `outcomes` table: outcome logging with hook/channel tracking
- `opportunities` table: opportunity scores (matchFit, timing, closeProb, companyQuality, reachability, strategic, opportunityScore), expectedValue, confidenceLevel, evidenceCount, missingSignals, whyNow, counterEvidence, decisionSentence, recommendedAction — unique on (candidateId, company, hookType, channel)
- `company_truth` table: per-company behavioral signals — responseSpeedScore, offerAcceptanceScore, processQualityScore, roleClarityScore, candidateDropoffRisk, freelancerFitScore, silentHighPerformerFitScore, underutilizedFreelancerFitScore, averageTimeToDecision
- `reengagement_suggestions` table: generated reengagement suggestions with suggestedHook, suggestedChannel, triggerReason, urgencyLevel, confidenceLevel, isActed
- `scoring_events` table: immutable scoring event log — candidateId, roleId, scoredAt, replyProb, interestProb, placementProb, peScore, signalsSnapshot (JSON), weightConfigVersion — foundation for future model evaluation
- `contact_schedule` table: follow-up cadence tracking — candidateId, roleId, actionType (nba_action_type), scheduledFor, sentAt, cooldownUntil, channel
- `nba_events` table: NBA feedback loop — candidateId, actionType, actionEv, recommendedAt, actedOn (boolean|null), skipReason, outcomeReference

### Seed Data
Run `pnpm --filter @workspace/scripts run seed-ros-x` to seed 10 demo candidates (skips if already seeded).

## Packages

### `artifacts/ros-x` (`@workspace/ros-x`)
React + Vite frontend. 4 pages: Feed, Pipeline, Scout, Intel. Uses generated React Query hooks from `@workspace/api-client-react`.

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes live in `src/routes/` and use `@workspace/api-zod` for request and response validation and `@workspace/db` for persistence.

- Entry: `src/index.ts` — reads `PORT`, starts Express
- App setup: `src/app.ts` — mounts CORS, JSON/urlencoded parsing, routes at `/api`
- Routes: `src/routes/index.ts` mounts sub-routers; `src/routes/health.ts` exposes `GET /health` (full path: `/api/health`)
- Depends on: `@workspace/db`, `@workspace/api-zod`
- `pnpm --filter @workspace/api-server run dev` — run the dev server
- `pnpm --filter @workspace/api-server run build` — production esbuild bundle (`dist/index.cjs`)
- Build bundles an allowlist of deps (express, cors, pg, drizzle-orm, zod, etc.) and externalizes the rest

### `lib/db` (`@workspace/db`)

Database layer using Drizzle ORM with PostgreSQL. Exports a Drizzle client instance and schema models.

- `src/index.ts` — creates a `Pool` + Drizzle instance, exports schema
- `src/schema/index.ts` — barrel re-export of all models
- `src/schema/candidates.ts` — `candidatesTable`, `outcomesTable`, `roleTemplatesTable`, `candidateEventsTable` (decision memory layer), `ghostingSignalsTable`, `talentClustersTable`
- `src/schema/nba.ts` — `contactScheduleTable`, `nbaEventsTable` (NBA feedback loop)
- `drizzle.config.ts` — Drizzle Kit config (requires `DATABASE_URL`, automatically provided by Replit)
- Exports: `.` (pool, db, schema), `./schema` (schema only)

Production migrations are handled by Replit when publishing. In development, we just use `pnpm --filter @workspace/db run push`, and we fallback to `pnpm --filter @workspace/db run push-force`.

### `lib/api-spec` (`@workspace/api-spec`)

Owns the OpenAPI 3.1 spec (`openapi.yaml`) and the Orval config (`orval.config.ts`). Running codegen produces output into two sibling packages:

1. `lib/api-client-react/src/generated/` — React Query hooks + fetch client
2. `lib/api-zod/src/generated/` — Zod schemas

Run codegen: `pnpm --filter @workspace/api-spec run codegen`

### `lib/api-zod` (`@workspace/api-zod`)

Generated Zod schemas from the OpenAPI spec (e.g. `HealthCheckResponse`). Used by `api-server` for response validation.

### `lib/api-client-react` (`@workspace/api-client-react`)

Generated React Query hooks and fetch client from the OpenAPI spec (e.g. `useHealthCheck`, `healthCheck`).

### `scripts` (`@workspace/scripts`)

Utility scripts package. Each script is a `.ts` file in `src/` with a corresponding npm script in `package.json`. Run scripts via `pnpm --filter @workspace/scripts run <script>`. Scripts can import any workspace package (e.g., `@workspace/db`) by adding it as a dependency in `scripts/package.json`.
