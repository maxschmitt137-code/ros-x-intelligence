import { pgTable, serial, text, real, integer, timestamp, pgEnum } from "drizzle-orm/pg-core";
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
]);

export const confidenceLevelEnum = pgEnum("confidence_level", [
  "low",
  "medium",
  "high",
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

  // Staging queue — where the candidate lives in the workflow
  feedStatus: feedStatusEnum("feed_status").notNull().default("active"),
  importedFromBucket: text("imported_from_bucket"),
  importedFromQuery: text("imported_from_query"),

  hookType: text("hook_type"),
  bestChannel: text("best_channel"),
  switchReason: text("switch_reason"),
  notes: text("notes"),
  lastOutreach: timestamp("last_outreach", { withTimezone: true }),
  windowDecay: real("window_decay"),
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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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

export type Candidate = typeof candidatesTable.$inferSelect;
export type InsertCandidate = z.infer<typeof insertCandidateSchema>;
export type Outcome = typeof outcomesTable.$inferSelect;
export type InsertOutcome = z.infer<typeof insertOutcomeSchema>;
