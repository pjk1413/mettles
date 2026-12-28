import { loadEnv } from "../../tools/env.mjs";

/** Points DATABASE_URL at the test database, so tests never touch development data. */
export function useTestDatabase(): void {
  loadEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set. Copy it from .env.example into .env.local.");
  Object.assign(process.env, {
    DATABASE_URL: url,
    FAKE_SERVICES: "1",
    CHECKER_TOKEN: "test-checker-token-at-least-32-characters",
    TASKS_TOKEN: "test-tasks-token-at-least-32-characters-ok",
  });
}
