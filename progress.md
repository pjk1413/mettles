# Progress

## Current verified state
- Start: `./init.sh`, then `pnpm dev` (site), `pnpm dev:worker`, `pnpm dev:checker`.
- Verify: `pnpm verify && pnpm e2e`.
- F01 and F02 are passing. Next: F03.
- Blocked: nothing.

## Waiting for Patrick
Nothing blocks the build. Before paid launch: the bracketed text, and a person to review the high-risk code (`HARNESS_SPEC.md`).

## Session log
Newest first. Keep the last three here; move older ones to `docs/history/progress.md`.

### 2026-12-28: F02 Safe lookups and the fixture internet
- Added DNS, HTTP and TLS transports that validate targets before connecting, and loopback fixtures for network tests.
- `pnpm verify`: 96 tests passed, including the production checker probe. `pnpm e2e`: 14 passed. [Evidence](docs/evidence/F02/README.md) records the network limits, cleanup, and mutation.
- Next: F03.

### 2026-12-28: F01 Site shell and public pages
- `./init.sh` passed on the Mac after PostgreSQL 17 was installed. Corepack fetched the pinned pnpm from the npm registry's .com endpoint after the .org endpoint timed out.
- Built the public pages, launch-list form, support form and error pages. Paid buttons lead to the launch list.
- `pnpm verify`: 39 tests passed and builds verified. `pnpm e2e`: 14 passed. [Evidence](docs/evidence/F01/README.md) includes both viewports, the persistence mutation and sanitized error behavior.
- Next: F02.

### 2026-12-27: harness initialization (Claude)
- New repo, modeled on Concourse C. Every layer has real code: the launch list (core, API, migration), domain parsing (checks), and healthy web, worker and checker services.
- `./init.sh` passes from a clean clone with no database. `pnpm verify`: pass (34 tests, build, startup refusals). `pnpm e2e`: 6 passed.
- Planted violations were caught, each with its fix in the message: a checker import of core, a query outside a repo, wall clock, `process.env`, a direct `fetch`, a table without row level security, an edited feature step, and a pass without evidence.
- Run on Linux with Node 22 and Postgres 16. Not yet run on the Mac mini.
- Next: F01.
