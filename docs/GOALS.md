# The goal

One paste builds the whole MVP.

## Before you paste
1. Clone this repo on the Mac mini and open the folder as a project in the Codex desktop app.
2. `brew services start postgresql@17` if Postgres isn't running. `init.sh` makes its own databases.
3. Give this project full access, as with Concourse C. The goal pauses at every approval otherwise, and Playwright's Chromium can't start inside the macOS sandbox. Full access reaches everything your Mac user can, so a separate macOS user without cloud sign-ins is safer.
4. In Codex settings, turn on "Prevent sleep while running", and keep paid credits and automatic top-up off.
5. Model: GPT-6.2 Sol, high reasoning.

## Paste this
```text
/goal Follow AGENTS.md and build all of Mettles: features F01 to F25 in feature_list.json, in order, one at a time, each to its definition of done (every verification step met, pnpm verify and pnpm e2e passing, evidence recorded, progress.md and AGENTS.md "Current work" updated, committed and pushed to main). Start with ./init.sh, then use pnpm next to get each feature. Go straight on from one feature to the next. Do not stop to ask me anything: where the docs are silent, choose the simplest option that fits docs/product/ and note it in the feature's plan; where something is Patrick's, write it under "Waiting for Patrick" in progress.md, mark only that feature blocked, and continue with the next. Use the fake services; never use real accounts, keys or cloud tools. Build only what the verification steps ask for, and log other ideas in docs/exec-plans/tech-debt-tracker.md. Never weaken a test or change a locked file. Done when F01 to F25 are all "passing", or "blocked" with the reason in their notes, a fresh ./init.sh and pnpm e2e pass, everything is pushed, and CI on main is green.
```

## If it stops
Everything needed to carry on is in the repo. When usage limits stop a run, wait for the reset, then resume the goal from its progress row, or paste the same goal again in a new chat. It picks up at the unfinished feature.

## Watching it
`pnpm next` shows how many features pass. `progress.md` has the latest notes and anything waiting for you. After F08 the free checks work: `pnpm dev` and `pnpm dev:checker`, then http://localhost:3100.
