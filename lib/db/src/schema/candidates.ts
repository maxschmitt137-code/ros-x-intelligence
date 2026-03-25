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
  alphaScore: real("alpha_score").notNull().default(0),
  switchProbability: real("switch_probability").notNull().default(0),
  contactability: real("contactability").notNull().default(0),
  outreachPriority: real("outreach_priority").notNull().default(0),
  placementEnergy: real("placement_energy").notNull().default(0),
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
