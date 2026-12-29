CREATE TABLE "site_proofs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"token" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"method" text,
	"started_at" timestamp with time zone NOT NULL,
	"proved_at" timestamp with time zone,
	"first_miss_at" timestamp with time zone,
	"last_checked_at" timestamp with time zone,
	"next_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "site_proofs_token_unique" UNIQUE("token"),
	CONSTRAINT "site_proofs_workspace_site" UNIQUE("workspace_id","site_id")
);
--> statement-breakpoint
ALTER TABLE "site_proofs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "site_proofs" ADD CONSTRAINT "site_proofs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_proofs" ADD CONSTRAINT "site_proofs_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_proofs_next_at" ON "site_proofs" USING btree ("next_at");