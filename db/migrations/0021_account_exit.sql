CREATE TABLE "auth_deletions" (
	"auth_id" uuid PRIMARY KEY NOT NULL,
	"next_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_deletions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "user_id" uuid;--> statement-breakpoint
CREATE INDEX "auth_deletions_due" ON "auth_deletions" USING btree ("next_at");--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_workspace" ON "messages" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "messages_user" ON "messages" USING btree ("user_id");
--> statement-breakpoint
UPDATE "messages" AS message
SET "user_id" = account."id"
FROM "users" AS account
WHERE message."kind" IN ('confirm-email', 'reset-password', 'payment-failed', 'proof')
  AND message."destination" = account."email";
--> statement-breakpoint
UPDATE "messages" AS message
SET "workspace_id" = recipient."workspace_id"
FROM "alert_recipients" AS recipient
WHERE message."kind" IN ('alert', 'alert-invite', 'alert-test')
  AND split_part(message."key", '/', 1) = 'alert'
  AND split_part(message."key", '/', 2) = recipient."id"::text;
--> statement-breakpoint
UPDATE "messages" AS message
SET "workspace_id" = workspace."id"
FROM "workspaces" AS workspace
WHERE message."kind" IN ('slack', 'webhook')
  AND split_part(message."key", '/', 1) = 'integration'
  AND split_part(message."key", '/', 3) = workspace."id"::text;
