# Clean state checklist

Before ending a session or committing a feature:
- [ ] `git status` shows only intended changes; no stray files, logs or screenshots outside `docs/evidence/`.
- [ ] `pnpm verify` and `pnpm e2e` pass.
- [ ] No `TODO` without a line in the tech debt tracker.
- [ ] `feature_list.json`: at most one `in_progress`; every `passing` has evidence.
- [ ] `progress.md` has today's session entry and the next action.
- [ ] AGENTS.md "Current work" names the next feature.
- [ ] Pushed to `main`, and CI is green, or its failure is the next task.
