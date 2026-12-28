ALTER TABLE "result_parts" ADD COLUMN "lease_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "result_parts" ADD COLUMN "selector" text;