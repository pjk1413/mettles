# Mettles: agent guide

Mettles checks the parts of a website that break quietly, says what changed, and explains the fix. Free checks need no account; a subscription called Watch repeats them and sends alerts. This file is the map. Details live in `docs/`.

## Start every session
1. `./init.sh`: installs, sets up the local database, runs `pnpm verify`. If it fails, fixing it is your first task.
2. Read `progress.md` (the verified state and the last sessions' notes).
3. `pnpm next` prints the feature to work on and its steps. Only one feature is `in_progress` at a time.

## Work on one feature
1. Set its status to `in_progress` in `feature_list.json` and commit that.
2. For anything bigger than a few files, write a short plan in `docs/exec-plans/active/<id>.md` (copy `docs/exec-plans/TEMPLATE.md`).
3. Read the screens it names in `design/screens/` and `design/images/`, and the parts of `docs/product/` it touches.
4. Build exactly what the `verification` steps ask for, with the simplest code that meets them. Handle obvious bad input, then stop.
5. Write the tests the steps describe. Unit and integration tests sit next to the code (`*.test.ts`), browser tests in `tests/e2e/<id>-*.spec.ts`.
6. Run the full check: `pnpm verify && pnpm e2e`. Look at changed screens at 390 and 1280 px and compare them with `design/images/`.
7. Review your own change with the `review-change` skill.
8. Record short evidence in the feature: commands with their pass counts, and screenshot paths under `docs/evidence/<id>/`. Set status `passing`.
9. Update `progress.md` and "Current work" below. Move the plan to `docs/exec-plans/completed/`. Commit as `F0X: <title>`, push to `main`, and check CI. A red CI is the next task.

Then start the next feature without waiting for anyone.

## Definition of done
Every verification step is met, `pnpm verify` and `pnpm e2e` pass, evidence is recorded, the tree is clean (`docs/clean-state-checklist.md`), and the commit is pushed. Never mark a feature passing without evidence. Never weaken, skip or delete a test to get there.

## Keep it simple
- Do not defend against cases no step or product doc mentions. If something important seems missing, add a line to `docs/exec-plans/tech-debt-tracker.md` and keep going.
- Files stay under 300 lines. At most 3 new migrations per feature, and committed migrations never change.
- If a check fails, read its message: it says how to fix the problem. Fix the cause; do not disable the check.
- If the same thing fails three times, write what you tried in `progress.md`, set the feature `blocked` with the reason in its notes, leave the tree green, and go on to the next one.
- Keep `progress.md` under 150 lines. Older entries move to `docs/history/progress.md`.

## Decide yourself, or leave it for Patrick
Nobody is watching the run, so don't stop to ask. Where a doc is silent, pick the simplest option that fits the product rules, write one line in the feature's plan, and go on. Work with fakes: no feature needs a real key or account.

These are Patrick's. Don't do them. Write the question under "Waiting for Patrick" in `progress.md`, mark only the affected feature `blocked`, and continue:
- deploying, or using any cloud, Stripe, Supabase, Slack, Resend or DNS account, even if this Mac is signed in to one
- real keys, real customer data, or deleting data anywhere except the `mettles` and `mettles_test` local databases
- changing a product rule, a check's rules, the design, `HARNESS_SPEC.md`, or a feature's title, behavior or steps (`pnpm check:locked` notices; never run its `--accept`)
- adding a paid service or another outside API

Stay inside this folder. Other projects on this Mac, including Concourse C, are off limits. Mettles uses ports 3100 to 3102 and 4410 to 4419.

## Where things are
| Need | Look in |
|---|---|
| What we build, rules, plans, wording | `docs/product/PRODUCT.md` |
| Exactly what each check does and when it alerts | `docs/product/CHECKS.md` |
| Look and feel; which screen is which address | `docs/product/DESIGN.md`, `design/README.md` |
| Security requirements | `docs/product/SECURITY.md` |
| Data model | `docs/product/DATA.md` |
| Layers and allowed imports | `ARCHITECTURE.md` |
| Why it's set up this way, acceptance list | `HARNESS_SPEC.md`, `.specify/memory/constitution.md` |
| How a change is judged | `docs/evaluator-rubric.md` |
| Skills | `.agents/skills/` (run-and-verify, drive-browser, review-change) |
| Library docs | `docs/references/README.md` |
| The goal to run | `docs/GOALS.md` |

## Commands
`./init.sh` set up and verify · `pnpm next` the next feature · `pnpm dev` site on :3100 · `pnpm dev:worker` :3101 · `pnpm dev:checker` :3102 · `pnpm check` fast checks · `pnpm verify` checks plus build · `pnpm e2e` browser tests (after a build) · `pnpm db:reset` rebuild the local database · `pnpm db:generate --name <name>` new migration from schema changes

Settings live in `.env.local` (copied from `.env.example`). Read them in code only through `env()`.

## Current work
Six lines at most: what is done, what is next, what is blocked.

9 of 25 features are passing. Accounts support signup, email confirmation, sign-in, password reset and sign-out. The worker retries emails through the outbox. Next: **F10 Plans and payment**.
