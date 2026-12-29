CREATE TABLE "link_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"url" text NOT NULL,
	"url_digest" text NOT NULL,
	"skip" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"page_title" text,
	"last_checked_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	CONSTRAINT "link_page_site_url" UNIQUE("site_id","url_digest")
);
--> statement-breakpoint
ALTER TABLE "link_pages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "link_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"url_digest" text NOT NULL,
	"finding" jsonb NOT NULL,
	"baseline_domain" text,
	"baseline_url" text,
	"accepted" jsonb,
	"candidate" jsonb,
	"candidate_at" timestamp with time zone,
	"confirmed" jsonb,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "link_result_page_url" UNIQUE("page_id","url_digest")
);
--> statement-breakpoint
ALTER TABLE "link_results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "monitors" DROP CONSTRAINT "monitor_site_kind";--> statement-breakpoint
ALTER TABLE "monitors" ADD COLUMN "link_page_id" uuid;--> statement-breakpoint
ALTER TABLE "link_pages" ADD CONSTRAINT "link_pages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_pages" ADD CONSTRAINT "link_pages_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_results" ADD CONSTRAINT "link_results_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_results" ADD CONSTRAINT "link_results_page_id_link_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."link_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "link_page_workspace" ON "link_pages" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitors_link_page_id_link_pages_id_fk" FOREIGN KEY ("link_page_id") REFERENCES "public"."link_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "monitor_site_kind" ON "monitors" USING btree ("site_id","kind") WHERE "monitors"."link_page_id" is null;--> statement-breakpoint
ALTER TABLE "monitors" ADD CONSTRAINT "monitor_link_page" UNIQUE("link_page_id");