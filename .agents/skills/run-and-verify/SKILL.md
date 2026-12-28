---
name: run-and-verify
description: Start the services and run every check for the current feature, then record evidence.
---
# Run and verify

1. `./init.sh` if dependencies or the database might be stale. Otherwise `pnpm db:reset` for fresh local data.
2. Fast loop while working: `pnpm check`. One test: `pnpm vitest run <path>`.
3. Full check before marking a feature passing: `pnpm verify && pnpm e2e`. One browser spec: `pnpm e2e tests/e2e/<file> --project=phone`.
4. Try it by hand: `pnpm dev`, `pnpm dev:worker`, `pnpm dev:checker`. One tick: `curl -X POST -H "x-tasks-token: $TASKS_TOKEN" localhost:3101/tick`.
5. Evidence in `feature_list.json`: one short string per check, such as "pnpm verify: pass (42 tests, build)" and "pnpm e2e: 18 passed". Details and screenshots go in `docs/evidence/<id>/`.

If a server's port is busy, find what you started earlier and stop only that. If Playwright can't launch a browser, run `pnpm exec playwright install chromium`, or set PW_CHROMIUM_PATH in `.env.local`.
