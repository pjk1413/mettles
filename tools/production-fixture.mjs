// Synthetic settings for production entry point tests. No provider uses these outside test processes.
export const productionFixture = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://mettles:mettles@127.0.0.1:5432/mettles_test",
  WEB_URL: "https://web.mettles.test",
  CHECKER_URL: "https://checker.mettles.test",
  CHECKER_AUDIENCE: "https://checker.mettles.test",
  CHECK_STATE_KEY: "s".repeat(40),
  CHECKER_TOKEN: "c".repeat(40),
  TASKS_TOKEN: "t".repeat(40),
  SECRETS_KEY: "ed".repeat(32),
  SUPABASE_URL: "https://supabase.mettles.test",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-auth-role",
  RESEND_API_KEY: "fixture-mail",
  RESEND_WEBHOOK_SECRET: "fixture-inbound",
  INBOUND_DOMAIN: "incoming.mettles.test",
  MAIL_FROM: "Mettles <mail@mettles.test>",
  SUPPORT_EMAIL: "support@mettles.test",
  SLACK_CLIENT_ID: "fixture-slack-client",
  SLACK_CLIENT_SECRET: "fixture-slack-secret",
  FAKE_SERVICES: "0",
  PAID_SIGNUP: "0",
};

export const stripeFixture = {
  STRIPE_SECRET_KEY: "fixture-billing",
  STRIPE_WEBHOOK_SECRET: "fixture-billing-hook",
  STRIPE_SOLO_PRICE: "fixture-solo",
  STRIPE_AGENCY_PRICE: "fixture-agency",
  STRIPE_PORTAL_CONFIGURATION: "fixture-portal",
};

if (process.argv[1] === import.meta.filename) {
  const service = process.argv[2];
  const settings = service === "checker"
    ? { NODE_ENV: "production", CHECKER_TOKEN: productionFixture.CHECKER_TOKEN, FAKE_SERVICES: "0" }
    : { ...productionFixture, DATABASE_URL: "postgres://mettles:mettles@database/mettles_test" };
  for (const [key, value] of Object.entries(settings)) console.log(`${key}=${value}`);
}
