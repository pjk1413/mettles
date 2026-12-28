CREATE TABLE "launch_list" (
	"email" text PRIMARY KEY NOT NULL,
	"sites" text,
	"joined_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "launch_list" ENABLE ROW LEVEL SECURITY;