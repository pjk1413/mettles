### 2026-12-27: harness initialization (Claude)
- New repo, modeled on Concourse C. Every layer has real code: the launch list (core, API, migration), domain parsing (checks), and healthy web, worker and checker services.
- `./init.sh` passes from a clean clone with no database. `pnpm verify`: pass (34 tests, build, startup refusals). `pnpm e2e`: 6 passed.
- Planted violations were caught, each with its fix in the message: a checker import of core, a query outside a repo, wall clock, `process.env`, a direct `fetch`, a table without row level security, an edited feature step, and a pass without evidence.
- Run on Linux with Node 22 and Postgres 16. Not yet run on the Mac mini.
- Next: F01.
