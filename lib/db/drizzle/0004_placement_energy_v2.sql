ALTER TABLE "candidates" ADD COLUMN "reply_prob" real;
ALTER TABLE "candidates" ADD COLUMN "interest_prob" real;
ALTER TABLE "candidates" ADD COLUMN "placement_prob" real;

CREATE TABLE IF NOT EXISTS "scoring_events" (
  "id" serial PRIMARY KEY NOT NULL,
  "candidate_id" integer NOT NULL REFERENCES "candidates"("id") ON DELETE cascade,
  "role_id" integer,
  "scored_at" timestamp with time zone DEFAULT now() NOT NULL,
  "reply_prob" real NOT NULL,
  "interest_prob" real NOT NULL,
  "placement_prob" real NOT NULL,
  "pe_score" real NOT NULL,
  "signals_snapshot" jsonb DEFAULT '{}' NOT NULL,
  "weight_config_version" text DEFAULT 'v2.0' NOT NULL
);
