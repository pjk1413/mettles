CREATE TABLE "fake_auth_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"salt" text NOT NULL,
	"password_digest" text NOT NULL,
	"confirmed" boolean DEFAULT false NOT NULL,
	"confirm_key" text,
	"reset_key" text,
	CONSTRAINT "fake_auth_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "fake_auth_users" ENABLE ROW LEVEL SECURITY;