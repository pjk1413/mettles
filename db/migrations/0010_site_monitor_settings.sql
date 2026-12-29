ALTER TABLE "changes" ALTER COLUMN "issue_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "dkim_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "added_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "manual_check_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "changes" ADD COLUMN "monitor_id" uuid;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "last_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "last_state" text;--> statement-breakpoint
UPDATE "changes" SET "monitor_id" = "issues"."monitor_id"
FROM "issues" WHERE "changes"."issue_id" = "issues"."id";--> statement-breakpoint
ALTER TABLE "changes" ALTER COLUMN "monitor_id" SET NOT NULL;--> statement-breakpoint
UPDATE "monitors" SET "last_checked_at" = "summary"."checked_at"
FROM (
  SELECT "monitor_id", MAX("last_seen") AS "checked_at" FROM "observations" GROUP BY "monitor_id"
) AS "summary" WHERE "monitors"."id" = "summary"."monitor_id";--> statement-breakpoint
ALTER TABLE "changes" ADD CONSTRAINT "changes_monitor_id_monitors_id_fk" FOREIGN KEY ("monitor_id") REFERENCES "public"."monitors"("id") ON DELETE cascade ON UPDATE no action;
