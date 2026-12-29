import { defineConfig } from "vitest/config";

// Unit and integration tests. They use TEST_DATABASE_URL, which tests/setup resets before the run.
export default defineConfig({
  test: {
    include: ["packages/**/*.test.{ts,tsx}", "apps/**/*.test.{ts,tsx}", "tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/.next/**", "**/dist/**", "tests/isolation.test.ts"],
    globalSetup: ["tests/setup/global.ts"],
    setupFiles: ["tests/setup/each.ts"],
    fileParallelism: false,
  },
});
