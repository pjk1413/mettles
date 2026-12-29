import { z } from "zod";
import pendingText from "../pending-text.json" with { type: "json" };

// Every setting web and worker read. Read them only through env(). The checker has its own, shorter list.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url(),
  WEB_URL: z.url().default("http://localhost:3100"),
  CHECKER_URL: z.url().default("http://localhost:3102"),
  CHECKER_AUDIENCE: z.string().min(1).optional(),
  CHECK_STATE_KEY: z.string().min(32).default("local-check-state-key-at-least-32-characters"),
  CHECKER_TOKEN: z.string().min(32),
  TASKS_TOKEN: z.string().min(32),
  FAKE_SERVICES: z.enum(["0", "1"]).default("0"),
  PAID_SIGNUP: z.enum(["0", "1"]).default("0"),
  REVIEWED_BY: z.string().trim().min(1).optional(),
  SECRETS_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/u).optional(),
  SUPABASE_URL: z.url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  RESEND_WEBHOOK_SECRET: z.string().min(1).optional(),
  INBOUND_DOMAIN: z.string().regex(/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/u).default("in.mettles.dev"),
  MAIL_FROM: z.string().min(1).optional(),
  SUPPORT_EMAIL: z.email().optional(),
  FAKE_MAIL_DIR: z.string().min(1).default(".cache/mettles-mail"),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_SOLO_PRICE: z.string().min(1).optional(),
  STRIPE_AGENCY_PRICE: z.string().min(1).optional(),
  STRIPE_PORTAL_CONFIGURATION: z.string().min(1).optional(),
  SLACK_CLIENT_ID: z.string().min(1).optional(),
  SLACK_CLIENT_SECRET: z.string().min(1).optional(),
  SLACK_TEST_URL: z.url().optional(),
  TEST_NOW: z.iso.datetime().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

const productionRequired = [
  "WEB_URL", "CHECKER_URL", "CHECKER_AUDIENCE", "CHECK_STATE_KEY", "SECRETS_KEY",
  "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "RESEND_API_KEY", "RESEND_WEBHOOK_SECRET",
  "INBOUND_DOMAIN", "MAIL_FROM", "SUPPORT_EMAIL", "SLACK_CLIENT_ID", "SLACK_CLIENT_SECRET",
] as const;
const stripeSettings = [
  "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_SOLO_PRICE", "STRIPE_AGENCY_PRICE", "STRIPE_PORTAL_CONFIGURATION",
] as const;

function requireProductionSettings(settings: Env, source: NodeJS.ProcessEnv): void {
  const paid = settings.PAID_SIGNUP === "1";
  const required = paid || stripeSettings.some((key) => source[key] !== undefined)
    ? [...productionRequired, ...stripeSettings] : productionRequired;
  const missing = required.filter((key) => !source[key]?.trim());
  if (missing.length) throw new Error(`Missing production settings: ${missing.join(", ")}.`);
  if (settings.FAKE_SERVICES === "1") throw new Error("FAKE_SERVICES=1 is not allowed in production.");
  if (source.TEST_NOW !== undefined) throw new Error("TEST_NOW is not allowed in production.");
  if (source.FAKE_MAIL_DIR !== undefined) throw new Error("FAKE_MAIL_DIR is not allowed in production.");
  for (const key of ["CHECK_STATE_KEY", "CHECKER_TOKEN", "TASKS_TOKEN"] as const) {
    if (settings[key].startsWith("local-")) throw new Error(`${key} still has its local value.`);
  }
  const database = new URL(settings.DATABASE_URL);
  if (!["postgres:", "postgresql:"].includes(database.protocol) ||
    database.pathname === "/mettles" && database.username === "mettles" && database.password === "mettles") {
    throw new Error("DATABASE_URL needs a production PostgreSQL connection.");
  }
  for (const key of ["WEB_URL", "CHECKER_URL", "SUPABASE_URL"] as const) {
    const url = new URL(source[key]!);
    if (url.protocol !== "https:" || url.username || url.password || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      throw new Error(`${key} needs a production HTTPS address.`);
    }
  }
  if (settings.STRIPE_SOLO_PRICE && settings.STRIPE_SOLO_PRICE === settings.STRIPE_AGENCY_PRICE) {
    throw new Error("STRIPE_SOLO_PRICE and STRIPE_AGENCY_PRICE must differ.");
  }
  if (paid && !settings.REVIEWED_BY) throw new Error("REVIEWED_BY is required to open paid signup.");
  if (paid && Object.values(pendingText).some((value) => /\[[^\]]*\]/u.test(value))) {
    throw new Error("PAID_SIGNUP=1 requires all bracketed text in pending-text.json to be resolved.");
  }
}

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Missing or invalid settings: ${names}. Copy .env.example to .env.local and fill them in.`);
  }
  if (parsed.data.PAID_SIGNUP !== "1" && /^(?:sk|rk)_live_/u.test(parsed.data.STRIPE_SECRET_KEY ?? "")) {
    throw new Error("A live STRIPE_SECRET_KEY requires PAID_SIGNUP=1.");
  }
  if (parsed.data.SLACK_TEST_URL) {
    const fixture = new URL(parsed.data.SLACK_TEST_URL);
    if (parsed.data.FAKE_SERVICES !== "1" || fixture.protocol !== "http:" ||
      !["localhost", "127.0.0.1"].includes(fixture.hostname) || fixture.username || fixture.password) {
      throw new Error("SLACK_TEST_URL requires the local Slack fixture.");
    }
  }
  if (parsed.data.NODE_ENV === "production") requireProductionSettings(parsed.data, process.env);
  cached = parsed.data;
  return cached;
}
