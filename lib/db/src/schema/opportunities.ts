import {
  pgTable,
  serial,
  text,
  real,
  integer,
  timestamp,
  pgEnum,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { candidatesTable, confidenceLevelEnum, decisionSourceEnum } from "./candidates";

export const opportunityActionEnum = pgEnum("opportunity_action", [
  "send_message",
  "book_call",
  "warm_up",
  "park",
  "reanimate",
  "pitch_job",
]);

export const hookTypeEnum = pgEnum("hook_type_enum", [
  "direct_job_pitch",
  "market_insight",
  "comp_upgrade",
  "growth_angle",
  "stealth_probe",
  "referral_angle",
  "timing_window",
  "pain_point",
]);

export const opportunitiesTable = pgTable(
  "opportunities",
  {
    id: serial("id").primaryKey(),
    candidateId: integer("candidate_id")
      .notNull()
      .references(() => candidatesTable.id, { onDelete: "cascade" }),
    jobId: integer("job_id"),
    company: text("company"),
    hookType: text("hook_type"),
    channel: text("channel"),

    matchFitScore: real("match_fit_score").notNull().default(0),
    timingReadinessScore: real("timing_readiness_score").notNull().default(0),
    closeProbabilityScore: real("close_probability_score").notNull().default(0),
    companyQualityScore: real("company_quality_score").notNull().default(0),
    reachabilityScore: real("reachability_score").notNull().default(0),
    strategicValueScore: real("strategic_value_score").notNull().default(0),
    opportunityScore: real("opportunity_score").notNull().default(0),

    estimatedFee: real("estimated_fee").notNull().default(0),
    expectedValue: real("expected_value").notNull().default(0),

    confidenceLevel: confidenceLevelEnum("confidence_level").notNull().default("low"),
    evidenceCount: integer("evidence_count").notNull().default(0),
    missingSignals: text("missing_signals").array().notNull().default([]),
    whyNow: text("why_now").array().notNull().default([]),
    counterEvidence: text("counter_evidence").array().notNull().default([]),
    decisionSentence: text("decision_sentence"),
    recommendedAction: opportunityActionEnum("recommended_action"),
    decisionSource: decisionSourceEnum("decision_source").notNull().default("system_default"),
    scoreVersion: text("score_version").notNull().default("1.0"),

    hookUsed: text("hook_used"),
    channelUsed: text("channel_used"),
    outcome: text("outcome"),
    actedAt: timestamp("acted_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("opportunities_unique_idx").on(
      table.candidateId,
      table.company,
      table.hookType,
      table.channel,
    ),
  ],
);

export const companyTruthTable = pgTable("company_truth", {
  id: serial("id").primaryKey(),
  company: text("company").notNull().unique(),
  responseSpeedScore: real("response_speed_score").notNull().default(0.5),
  offerAcceptanceScore: real("offer_acceptance_score").notNull().default(0.5),
  processQualityScore: real("process_quality_score").notNull().default(0.5),
  roleClarityScore: real("role_clarity_score").notNull().default(0.5),
  candidateDropoffRisk: real("candidate_dropoff_risk").notNull().default(0.3),
  freelancerFitScore: real("freelancer_fit_score").notNull().default(0.5),
  silentHighPerformerFitScore: real("silent_high_performer_fit_score").notNull().default(0.5),
  underutilizedFreelancerFitScore: real("underutilized_freelancer_fit_score").notNull().default(0.5),
  averageTimeToDecision: integer("average_time_to_decision"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reengagementSuggestionsTable = pgTable("reengagement_suggestions", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id")
    .notNull()
    .references(() => candidatesTable.id, { onDelete: "cascade" }),
  suggestedHook: text("suggested_hook").notNull(),
  suggestedChannel: text("suggested_channel").notNull(),
  triggerReason: text("trigger_reason").notNull(),
  urgencyLevel: text("urgency_level").notNull().default("low"),
  confidenceLevel: confidenceLevelEnum("confidence_level").notNull().default("low"),
  isActed: integer("is_acted").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertOpportunitySchema = createInsertSchema(opportunitiesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertCompanyTruthSchema = createInsertSchema(companyTruthTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertReengagementSuggestionSchema = createInsertSchema(reengagementSuggestionsTable).omit({
  id: true,
  createdAt: true,
});

export type Opportunity = typeof opportunitiesTable.$inferSelect;
export type InsertOpportunity = z.infer<typeof insertOpportunitySchema>;
export type CompanyTruth = typeof companyTruthTable.$inferSelect;
export type InsertCompanyTruth = z.infer<typeof insertCompanyTruthSchema>;
export type ReengagementSuggestion = typeof reengagementSuggestionsTable.$inferSelect;
export type InsertReengagementSuggestion = z.infer<typeof insertReengagementSuggestionSchema>;
