CREATE TABLE "check_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"due_at" timestamp with time zone,
	"checked_at" timestamp with time zone,
	"missed_at" timestamp with time zone,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "check_ins_job_due" UNIQUE("job_id","due_at")
);
--> statement-breakpoint
ALTER TABLE "check_ins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"site_id" uuid,
	"name" text NOT NULL,
	"schedule" jsonb NOT NULL,
	"grace" integer NOT NULL,
	"key_digest" text NOT NULL,
	"key_start" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"alerts_paused_at" timestamp with time zone,
	"last_check_in_at" timestamp with time zone,
	"next_due_at" timestamp with time zone,
	"scheduled_zone" text NOT NULL,
	"late_due_at" timestamp with time zone,
	"rate_since" timestamp with time zone,
	"rate_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "jobs_key_digest_unique" UNIQUE("key_digest")
);
--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "check_ins_job_recent" ON "check_ins" USING btree ("job_id","recorded_at");--> statement-breakpoint
CREATE INDEX "jobs_workspace_site" ON "jobs" USING btree ("workspace_id","site_id");--> statement-breakpoint
CREATE INDEX "jobs_next_due" ON "jobs" USING btree ("next_due_at");