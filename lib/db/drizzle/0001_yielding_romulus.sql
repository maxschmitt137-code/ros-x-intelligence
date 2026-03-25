CREATE TYPE "public"."feed_status" AS ENUM('staged', 'active', 'parked', 'rejected');--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "feed_status" "feed_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "imported_from_bucket" text;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "imported_from_query" text;