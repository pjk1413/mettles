CREATE TABLE "form_tests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"digest" text NOT NULL,
	"attempt" integer NOT NULL,
	"status" text DEFAULT 'sending' NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"deadline" timestamp with time zone NOT NULL,
	"arrived_at" timestamp with time zone,
	"reason" text,
	CONSTRAINT "form_tests_digest_unique" UNIQUE("digest")
);
--> statement-breakpoint
ALTER TABLE "form_tests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"form_index" integer NOT NULL,
	"fingerprint" text NOT NULL,
	"address" text NOT NULL,
	"schedule" text NOT NULL,
	"schedule_zone" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"enabled_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"next_at" timestamp with time zone,
	"next_attempt" integer DEFAULT 1 NOT NULL,
	"active_test_id" uuid,
	"last_arrived_at" timestamp with time zone,
	"issue_at" timestamp with time zone,
	"last_manual_at" timestamp with time zone,
	CONSTRAINT "forms_address_unique" UNIQUE("address")
);
--> statement-breakpoint
ALTER TABLE "forms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "inbound_messages" (
	"event_digest" text PRIMARY KEY NOT NULL,
	"test_id" uuid,
	"received_at" timestamp with time zone NOT NULL,
	"matched" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbound_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "form_tests" ADD CONSTRAINT "form_tests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_tests" ADD CONSTRAINT "form_tests_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_messages" ADD CONSTRAINT "inbound_messages_test_id_form_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."form_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_tests_recent" ON "form_tests" USING btree ("form_id","sent_at");--> statement-breakpoint
CREATE INDEX "form_tests_deadline" ON "form_tests" USING btree ("deadline");--> statement-breakpoint
CREATE INDEX "forms_workspace_site" ON "forms" USING btree ("workspace_id","site_id");--> statement-breakpoint
CREATE INDEX "forms_next_at" ON "forms" USING btree ("next_at");--> statement-breakpoint
CREATE INDEX "inbound_messages_received_at" ON "inbound_messages" USING btree ("received_at");