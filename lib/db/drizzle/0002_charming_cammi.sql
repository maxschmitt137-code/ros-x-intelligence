CREATE TYPE "public"."decision_source" AS ENUM('system_default', 'template_override', 'operator_override');--> statement-breakpoint
ALTER TYPE "public"."outcome_type" ADD VALUE 'replied';--> statement-breakpoint
ALTER TYPE "public"."outcome_type" ADD VALUE 'call_booked';--> statement-breakpoint
ALTER TYPE "public"."outcome_type" ADD VALUE 'rejected_by_candidate';--> statement-breakpoint
CREATE TABLE "role_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"must_have_stack" text[] DEFAULT '{}' NOT NULL,
	"nice_to_have_stack" text[] DEFAULT '{}' NOT NULL,
	"reject_terms" text[] DEFAULT '{}' NOT NULL,
	"min_qualification_score" integer DEFAULT 50 NOT NULL,
	"preferred_locations" text[] DEFAULT '{}' NOT NULL,
	"hook_recommendation" text,
	"channel_recommendation" text,
	"notes" text,
	"is_built_in" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "imported_with_role_template_id" integer;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "template_score_delta" integer;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "template_score_reasons" text[];--> statement-breakpoint
ALTER TABLE "outcomes" ADD COLUMN "query_source" text;--> statement-breakpoint
ALTER TABLE "outcomes" ADD COLUMN "role_template_id" integer;--> statement-breakpoint
ALTER TABLE "outcomes" ADD COLUMN "decision_source" "decision_source";--> statement-breakpoint
ALTER TABLE "outcomes" ADD COLUMN "template_score_delta" integer;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_role_template_id_role_templates_id_fk" FOREIGN KEY ("role_template_id") REFERENCES "public"."role_templates"("id") ON DELETE set null ON UPDATE no action;