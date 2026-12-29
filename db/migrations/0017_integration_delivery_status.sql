ALTER TABLE "messages" ADD COLUMN "expired_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "messages_kind_destination" ON "messages" USING btree ("kind","destination","created_at");--> statement-breakpoint
ALTER TABLE "slack_connections" ADD CONSTRAINT "slack_connections_version_unique" UNIQUE("version");--> statement-breakpoint
ALTER TABLE "webhook_connections" ADD CONSTRAINT "webhook_connections_version_unique" UNIQUE("version");