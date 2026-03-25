CREATE TYPE "public"."knowledge_category" AS ENUM('hook_pattern', 'candidate_behavior', 'market_signal', 'channel_insight', 'objection_pattern', 'auto_learned');--> statement-breakpoint
CREATE TABLE "knowledge_entries" (
        "id" serial PRIMARY KEY NOT NULL,
        "source" text NOT NULL,
        "category" "knowledge_category" DEFAULT 'hook_pattern' NOT NULL,
        "raw_content" text NOT NULL,
        "summary" text NOT NULL,
        "insights" jsonb DEFAULT '{}' NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
