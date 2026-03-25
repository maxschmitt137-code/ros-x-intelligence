import { pgTable, serial, text, real, integer, timestamp, pgEnum, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const candidateTypeEnum = pgEnum("candidate_type", [
  "Active Hunter",
  "Dark Talent",
  "Passive Builder",
  "Freelance Contractor",
  "Upskilling Switcher",
  "Prestige Seeker",
  "Security First",
]);

export const candidateStateEnum = pgEnum("candidate_state", [
  "STABLE",
  "OPENING",
  "SWITCHING",
  "URGENT",
]);

export const outcomeTypeEnum = pgEnum("outcome_type", [
  "interested",
  "booked",
  "placed",
  "no_reply",
  "not_now",
  "wrong_timing",
  "wrong_hook",
  "comp_mismatch",
  "process_too_slow",
  "replied",
  "call_booked",
  "rejected_by_candidate",
]);

export const confidenceLevelEnum = pgEnum("confidence_level", [
  "low",
  "medium",
  "high",
]);

export const decisionSourceEnum = pgEnum("decision_source", [
  "system_default",
  "template_override",
  "operator_override",
]);

export const feedStatusEnum = pgEnum("feed_status", [
  "staged",
  "active",
  "parked",
  "rejected",
]);

export const candidatesTable = pgTable("candidates", {
  id: serial("id").primaryKey(),
  username: text("username").notNull(),
  fullName: text("full_name"),
  location: text("location"),
  profileUrl: text("profile_url"),
  avatarUrl: text("avatar_url"),
  role: text("role"),
  stack: text("stack").array().notNull().default([]),
  candidateType: candidateTypeEnum("candidate_type").notNull(),
  state: candidateStateEnum("state").notNull().default("STABLE"),

  // Legacy scores (kept for backward compat)
  alphaScore: real("alpha_score").notNull().default(0),
  switchProbability: real("switch_probability").notNull().default(0),
  contactability: real("contactability").notNull().default(0),
  outreachPriority: real("outreach_priority").notNull().default(0),
  placementEnergy: real("placement_energy").notNull().default(0),

  // Elite scoring engine — new columns (nullable, backward compat)
  qualificationScore: real("qualification_score"),
  activationScore: real("activation_score"),
  priorityScore: real("priority_score"),
  evidenceCount: integer("evidence_count"),
  confidenceLevel: confidenceLevelEnum("confidence_level"),
  redFlagCount: integer("red_flag_count"),
  redFlags: text("red_flags").array(),
  positiveSignals: text("positive_signals").array(),
  forkRatio: real("fork_ratio"),
  repoLanguages: text("repo_languages").array(),

  // 4-Axis scoring model
  reachabilityScore: real("reachability_score"),
  expectedValueScore: real("expected_value_score"),

  // GitHub signal layer (5 signal types, 0-1 each)
  githubBuildSignal: real("github_build_signal"),
  githubReasoningSignal: real("github_reasoning_signal"),
  githubTasteSignal: real("github_taste_signal"),
  githubMomentumSignal: real("github_momentum_signal"),
  githubSwitchSignal: real("github_switch_signal"),

  // Staging queue — where the candidate lives in the workflow
  feedStatus: feedStatusEnum("feed_status").notNull().default("active"),
  importedFromBucket: text("imported_from_bucket"),
  importedFromQuery: text("imported_from_query"),
  importedWithRoleTemplateId: integer("imported_with_role_template_id"),
  templateScoreDelta: integer("template_score_delta"),
  templateScoreReasons: text("template_score_reasons").array(),

  hookType: text("hook_type"),
  bestChannel: text("best_channel"),
  switchReason: text("switch_reason"),
  notes: text("notes"),
  lastOutreach: timestamp("last_outreach", { withTimezone: true }),
  windowDecay: real("window_decay"),

  // Behavioral Intelligence Layer
  phase: text("phase"),           // Stable | Friction | Curiosity | Exploration | Switching
  behavioralDriftScore: real("behavioral_drift_score"),   // 0–100
  frictionScore: real("friction_score"),                  // 0–100
  frictionLabel: text("friction_label"),                  // Low | Medium | High
  responseProbability: real("response_probability"),      // 0–1
  clusterIds: text("cluster_ids").array(),               // talent cluster IDs

  // Ghosting Risk Engine
  ghostingRiskScore: real("ghosting_risk_score"),         // 0–100
  ghostingRiskCalculatedAt: timestamp("ghosting_risk_calculated_at", { withTimezone: true }),

  // 3-Layer PE Scoring v2
  replyProb: real("reply_prob"),           // 0–100: likelihood of reply to outreach
  interestProb: real("interest_prob"),     // 0–100: likelihood of positive interest after reply
  placementProb: real("placement_prob"),   // 0–100: likelihood of actual placement

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const roleTemplatesTable = pgTable("role_templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  mustHaveStack: text("must_have_stack").array().notNull().default([]),
  niceToHaveStack: text("nice_to_have_stack").array().notNull().default([]),
  rejectTerms: text("reject_terms").array().notNull().default([]),
  minQualificationScore: integer("min_qualification_score").notNull().default(50),
  preferredLocations: text("preferred_locations").array().notNull().default([]),
  hookRecommendation: text("hook_recommendation"),
  channelRecommendation: text("channel_recommendation"),
  notes: text("notes"),
  isBuiltIn: integer("is_built_in").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const outcomesTable = pgTable("outcomes", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidatesTable.id, { onDelete: "cascade" }),
  outcomeType: outcomeTypeEnum("outcome_type").notNull(),
  channel: text("channel"),
  hookUsed: text("hook_used"),
  notes: text("notes"),
  querySource: text("query_source"),
  roleTemplateId: integer("role_template_id").references(() => roleTemplatesTable.id, { onDelete: "set null" }),
  decisionSource: decisionSourceEnum("decision_source"),
  templateScoreDelta: integer("template_score_delta"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const eventTypeEnum = pgEnum("event_type", [
  "imported",
  "promoted",
  "parked",
  "rejected",
  "state_changed",
  "outcome_logged",
  "contacted",
  "note_updated",
]);

export const candidateEventsTable = pgTable("candidate_events", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidatesTable.id, { onDelete: "cascade" }),
  eventType: eventTypeEnum("event_type").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  reason: text("reason"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertCandidateEventSchema = createInsertSchema(candidateEventsTable).omit({
  id: true,
  createdAt: true,
});

export type CandidateEvent = typeof candidateEventsTable.$inferSelect;
export type InsertCandidateEvent = z.infer<typeof insertCandidateEventSchema>;

export const insertCandidateSchema = createInsertSchema(candidatesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  outreachPriority: true,
  placementEnergy: true,
});

export const insertOutcomeSchema = createInsertSchema(outcomesTable).omit({
  id: true,
  createdAt: true,
});

export const insertRoleTemplateSchema = createInsertSchema(roleTemplatesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  isBuiltIn: true,
});

export const ghostingSignalTypeEnum = pgEnum("ghosting_signal_type", [
  "response_delay_drift",
  "stage_slowdown",
  "repeated_reschedules",
  "shorter_replies",
  "comp_mismatch_signal",
  "process_length_breach",
  "competitor_heat",
  "no_urgency_signal",
  "silence_after_positive",
]);

export const ghostingSignalsTable = pgTable("ghosting_signals", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidatesTable.id, { onDelete: "cascade" }),
  signalType: ghostingSignalTypeEnum("signal_type").notNull(),
  signalValue: real("signal_value").notNull().default(0),
  context: jsonb("context"),
  detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
});

export type GhostingSignal = typeof ghostingSignalsTable.$inferSelect;
export type InsertGhostingSignal = typeof ghostingSignalsTable.$inferInsert;

export const talentClustersTable = pgTable("talent_clusters", {
  id: serial("id").primaryKey(),
  label: text("label").notNull(),
  sharedTech: text("shared_tech").array().notNull().default([]),
  memberIds: integer("member_ids").array().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertTalentClusterSchema = createInsertSchema(talentClustersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type TalentCluster = typeof talentClustersTable.$inferSelect;
export type InsertTalentCluster = z.infer<typeof insertTalentClusterSchema>;

export const knowledgeCategoryEnum = pgEnum("knowledge_category", [
  "hook_pattern",
  "candidate_behavior",
  "market_signal",
  "channel_insight",
  "objection_pattern",
  "auto_learned",
]);

export const knowledgeEntriesTable = pgTable("knowledge_entries", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(),
  category: knowledgeCategoryEnum("category").notNull().default("hook_pattern"),
  rawContent: text("raw_content").notNull(),
  summary: text("summary").notNull(),
  insights: jsonb("insights").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertKnowledgeEntrySchema = createInsertSchema(knowledgeEntriesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type KnowledgeEntry = typeof knowledgeEntriesTable.$inferSelect;
export type InsertKnowledgeEntry = z.infer<typeof insertKnowledgeEntrySchema>;

export const scoringEventsTable = pgTable("scoring_events", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidatesTable.id, { onDelete: "cascade" }),
  roleId: integer("role_id"),
  scoredAt: timestamp("scored_at", { withTimezone: true }).notNull().defaultNow(),
  replyProb: real("reply_prob").notNull(),
  interestProb: real("interest_prob").notNull(),
  placementProb: real("placement_prob").notNull(),
  peScore: real("pe_score").notNull(),
  signalsSnapshot: jsonb("signals_snapshot").notNull().default({}),
  weightConfigVersion: text("weight_config_version").notNull().default("v2.0"),
});

export const insertScoringEventSchema = createInsertSchema(scoringEventsTable).omit({
  id: true,
  scoredAt: true,
});

export type ScoringEvent = typeof scoringEventsTable.$inferSelect;
export type InsertScoringEvent = z.infer<typeof insertScoringEventSchema>;

export type Candidate = typeof candidatesTable.$inferSelect;
export type InsertCandidate = z.infer<typeof insertCandidateSchema>;
export type Outcome = typeof outcomesTable.$inferSelect;
export type InsertOutcome = z.infer<typeof insertOutcomeSchema>;
export type RoleTemplate = typeof roleTemplatesTable.$inferSelect;
export type InsertRoleTemplate = z.infer<typeof insertRoleTemplateSchema>;
