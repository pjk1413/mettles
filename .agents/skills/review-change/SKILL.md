---
name: review-change
description: Review your own change against the rubric before marking a feature passing.
---
# Review a change

If you can start a helper agent with fresh context, have it do steps 1 to 4 and report back. Otherwise do them yourself.

1. Read `git diff origin/main` as a reviewer seeing it cold.
2. Score it with `docs/evaluator-rubric.md`. For Correctness, read each test and ask whether it would fail if the feature were broken. Break one important line, see a test fail, and restore it.
3. Check the rules in `docs/product/PRODUCT.md`, and `SECURITY.md` for anything touching customers' data, outside addresses, sign-in or money.
4. Check Scope hard: remove anything the steps didn't ask for, and log ideas in `docs/exec-plans/tech-debt-tracker.md`.
5. If the score is below Accept, fix and run `pnpm verify && pnpm e2e` again. Put the final score in the feature's notes.
