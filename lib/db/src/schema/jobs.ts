import {
  pgTable,
  serial,
  text,
  real,
  integer,
  timestamp,
  pgEnum,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { candidatesTable } from "./candidates";

export const remoteTypeEnum = pgEnum("remote_type", [
  "remote",
  "hybrid",
  "onsite",
]);

export const seniorityEnum = pgEnum("seniority", [
  "junior",
  "mid",
  "senior",
  "staff",
  "principal",
]);

export const matchActionEnum = pgEnum("match_action", [
  "CONTACT NOW",
  "WARM UP",
  "PARK",
  "NOT WORTH",
]);

export const jobsTable = pgTable("jobs", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  company: text("company").notNull(),
  location: text("location"),
  remoteType: remoteTypeEnum("remote_type").notNull().default("remote"),
  rawDescription: text("raw_description").notNull(),
  stackCore: text("stack_core").array().notNull().default([]),
  seniority: seniorityEnum("seniority").notNull().default("mid"),
  urgencyScore: real("urgency_score").notNull().default(0.5),
  realismScore: real("realism_score").notNull().default(0.7),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const candidateJobMatchesTable = pgTable("candidate_job_matches", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id")
    .notNull()
    .references(() => jobsTable.id, { onDelete: "cascade" }),
  candidateId: integer("candidate_id")
    .notNull()
    .references(() => candidatesTable.id, { onDelete: "cascade" }),

  stackFit: real("stack_fit").notNull().default(0),
  timingFit: real("timing_fit").notNull().default(0),
  seniorityFit: real("seniority_fit").notNull().default(0),
  locationFit: real("location_fit").notNull().default(0),
  reachability: real("reachability").notNull().default(0),
  closeProbability: real("close_probability").notNull().default(0),
  placementValue: real("placement_value").notNull().default(0),
  finalMatchScore: real("final_match_score").notNull().default(0),

  whyMatch: text("why_match").array().notNull().default([]),
  whyNot: text("why_not").array().notNull().default([]),
  recommendedAction: matchActionEnum("recommended_action").notNull().default("WARM UP"),
  outreachHook: text("outreach_hook"),
  estimatedFee: real("estimated_fee").notNull().default(0),
  expectedValue: real("expected_value").notNull().default(0),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertJobSchema = createInsertSchema(jobsTable).omit({
  id: true,
  stackCore: true,
  seniority: true,
  urgencyScore: true,
  realismScore: true,
  createdAt: true,
  updatedAt: true,
});

export type Job = typeof jobsTable.$inferSelect;
export type InsertJob = z.infer<typeof insertJobSchema>;
export type CandidateJobMatch = typeof candidateJobMatchesTable.$inferSelect;
