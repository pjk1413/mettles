import { z } from "zod";

// The checker opens addresses that strangers type in, so it holds one secret and no database address. Keep it that way.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(3102),
  CHECKER_TOKEN: z.string().min(32),
  FIXTURE_INTERNET: z.enum(["0", "1"]).default("0"),
  FAKE_SERVICES: z.enum(["0", "1"]).default("0"),
});

export type CheckerEnv = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv): CheckerEnv {
  const parsed = schema.safeParse(source);
  if (!parsed.success) throw new Error(`Missing or invalid settings: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}.`);
  if (parsed.data.FIXTURE_INTERNET === "1" && parsed.data.FAKE_SERVICES !== "1") throw new Error("FIXTURE_INTERNET requires FAKE_SERVICES=1.");
  if (parsed.data.NODE_ENV === "production") {
    if (parsed.data.FAKE_SERVICES === "1") throw new Error("FAKE_SERVICES=1 is not allowed in production.");
    if (parsed.data.CHECKER_TOKEN.startsWith("local-")) throw new Error("CHECKER_TOKEN still has its local value.");
  }
  return parsed.data;
}
