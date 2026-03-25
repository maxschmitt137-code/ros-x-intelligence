import { pgTable, serial, text, real, integer, timestamp, pgEnum, boolean } from "drizzle-orm/pg-core";
import { candidatesTable } from "./candidates";

export const nbaActionTypeEnum = pgEnum("nba_action_type", [
  "first_touch",
  "follow_up",
  "re_engage",
  "address_objection",
  "push_to_close",
]);

export const nbaChannelEnum = pgEnum("nba_channel", [
  "email",
  "linkedin",
  "whatsapp",
  "github",
  "twitter",
]);

export const contactScheduleTable = pgTable("contact_schedule", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidatesTable.id, { onDelete: "cascade" }),
  roleId: integer("role_id"),
  actionType: nbaActionTypeEnum("action_type").notNull(),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  cooldownUntil: timestamp("cooldown_until", { withTimezone: true }),
  channel: nbaChannelEnum("channel"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const nbaEventsTable = pgTable("nba_events", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").notNull().references(() => candidatesTable.id, { onDelete: "cascade" }),
  actionType: nbaActionTypeEnum("action_type").notNull(),
  actionEv: real("action_ev").notNull(),
  recommendedAt: timestamp("recommended_at", { withTimezone: true }).notNull().defaultNow(),
  actedOn: boolean("acted_on"),
  skipReason: text("skip_reason"),
  outcomeReference: text("outcome_reference"),
});

export type ContactSchedule = typeof contactScheduleTable.$inferSelect;
export type NbaEvent = typeof nbaEventsTable.$inferSelect;
