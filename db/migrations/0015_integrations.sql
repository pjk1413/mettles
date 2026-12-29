CREATE TABLE "slack_connections" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"token" text,
	"team_id" text NOT NULL,
	"team_name" text NOT NULL,
	"channel_id" text,
	"channel_name" text,
	"disconnected_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "slack_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "slack_states" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"digest" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "slack_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhook_connections" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"address" text NOT NULL,
	"secret" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "webhook_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "slack_connections" ADD CONSTRAINT "slack_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slack_states" ADD CONSTRAINT "slack_states_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_connections" ADD CONSTRAINT "webhook_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;