# Architecture

```
visitor, customer ─▶ apps/web     Next.js ──────────┬──▶ Postgres (local: Homebrew; production: Supabase)
scheduler, 5 min ──▶ apps/worker  POST /tick ───────┤
                                                    └──▶ apps/checker ──▶ the internet
                                                         no database, one secret
```

TypeScript everywhere, Node 24 (22 works), pnpm workspaces. Browsers never talk to the database. Every read and write goes through our code, which checks access in the service layer.

**Why three services.** The checker opens addresses strangers type in, so it is the part most likely to be attacked. It holds nothing worth stealing.

## Packages
| Path | Holds | May import |
|---|---|---|
| `packages/base` | Clock, log, small helpers | Node only |
| `packages/checks` | Everything that looks at a site: parsing, rules, findings, and `net/`, the only code that opens customer-supplied addresses | base, zod, small parsing libraries |
| `packages/core` | Business logic, one folder per domain, plus `providers/` | base, checks (never `checks/src/net`), zod, drizzle-orm, postgres |
| `packages/ui` | Presentational React components and CSS | React, types from core and checks |
| `apps/web` | Pages and API handlers | core domains, `core/providers`, `core/http`, checks, ui |
| `apps/worker` | The scheduled tick: a list of steps, each calling a domain's service | core domains, `core/providers` |
| `apps/checker` | HTTP around `packages/checks` | base, checks |

## Layers inside a domain
`packages/core/src/<domain>/` has only these files. A long one may split with a suffix, like `service-alerts.ts`. A structural test enforces the names.

| File | Layer | May import |
|---|---|---|
| `types.ts` | zod schemas and inferred types | zod, other `types.ts` |
| `config.ts` | Constants and settings | its types, `providers/env` |
| `schema.ts` | Drizzle tables, each with `.enableRLS()` | its types and config, other `schema.ts` for foreign keys |
| `repo.ts` | Queries. Customer data is always filtered by workspace id | its schema, types, config, other `schema.ts` for joins, `providers/*` |
| `service.ts` | The domain's behavior | its repo, types, config, `providers/*`, other domains' `index.ts` |
| `index.ts` | Public surface: re-exports from service and types | the above |
| `*.test.ts` | Tests | anything |

**Providers** (`packages/core/src/providers/`) are the only way to reach the outside: `env`, `db`, `log`, `clock`, `http` now; auth, mail, payments, Slack, inbound mail and the checker as features need them. Each outside service is an interface with a real version and a fake chosen by `FAKE_SERVICES=1`. Providers never import a domain.

## Scheduled work
Cloud Scheduler calls `POST /tick` every 5 minutes. A tick finds what is due in Postgres and claims it with a lease and `FOR UPDATE SKIP LOCKED`. A missed, repeated or crashed tick does no harm. There is no queue product.

## Enforced by
- `pnpm check:locked`: product rules, design and feature steps have not changed.
- `pnpm lint`: no `process.env` outside `env()`, no wall clock outside the clock, no `Math.random`, no `console`, no direct `fetch` in domains, routes or the worker, no raw HTML, files under 300 lines, API input parsed with `parseQuery` and `parseJson`.
- `pnpm arch`: every import rule above. Each failure says the fix.
- `tests/structure.test.ts`: domain files, the task list's rules, short session files.
- `tests/database.test.ts`: row level security is on for every table.
- `pnpm check:migrations`: migrations are append-only, at most 3 new per change.
- `pnpm build`: the checker's bundle holds no database code. `tools/verify-startup.mjs`: every service refuses missing or development settings in production.

## Data and settings
Drizzle schema files are the source of truth; `pnpm db:generate --name <name>` writes SQL to `db/migrations/`. `db/seed.local.sql` is local and test data. Settings come from `.env.local` locally and Secret Manager in production.

## Outside services
Tests and local work always use the fakes.

| Service | Real | From |
|---|---|---|
| Sign-in | Supabase Auth, server side only | F09 |
| Email out and in | Resend | F09, F20 |
| Payments | Stripe Checkout, portal, webhooks | F10 |
| Slack | OAuth app and Web API | F18 |
| Hosting | Cloud Run ×3, Cloud Scheduler, Secret Manager, fixed outbound address | F24; Patrick deploys |
