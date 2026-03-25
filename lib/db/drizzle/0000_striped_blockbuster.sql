CREATE TYPE "public"."candidate_state" AS ENUM('STABLE', 'OPENING', 'SWITCHING', 'URGENT');--> statement-breakpoint
CREATE TYPE "public"."candidate_type" AS ENUM('Active Hunter', 'Dark Talent', 'Passive Builder', 'Freelance Contractor', 'Upskilling Switcher', 'Prestige Seeker', 'Security First');--> statement-breakpoint
CREATE TYPE "public"."confidence_level" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."outcome_type" AS ENUM('interested', 'booked', 'placed', 'no_reply', 'not_now', 'wrong_timing', 'wrong_hook', 'comp_mismatch', 'process_too_slow');--> statement-breakpoint
CREATE TABLE "candidates" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"full_name" text,
	"location" text,
	"profile_url" text,
	"avatar_url" text,
	"role" text,
	"stack" text[] DEFAULT '{}' NOT NULL,
	"candidate_type" "candidate_type" NOT NULL,
	"state" "candidate_state" DEFAULT 'STABLE' NOT NULL,
	"alpha_score" real DEFAULT 0 NOT NULL,
	"switch_probability" real DEFAULT 0 NOT NULL,
	"contactability" real DEFAULT 0 NOT NULL,
	"outreach_priority" real DEFAULT 0 NOT NULL,
	"placement_energy" real DEFAULT 0 NOT NULL,
	"qualification_score" real,
	"activation_score" real,
	"priority_score" real,
	"evidence_count" integer,
	"confidence_level" "confidence_level",
	"red_flag_count" integer,
	"red_flags" text[],
	"positive_signals" text[],
	"fork_ratio" real,
	"repo_languages" text[],
	"hook_type" text,
	"best_channel" text,
	"switch_reason" text,
	"notes" text,
	"last_outreach" timestamp with time zone,
	"window_decay" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outcomes" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate_id" integer NOT NULL,
	"outcome_type" "outcome_type" NOT NULL,
	"channel" text,
	"hook_used" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;