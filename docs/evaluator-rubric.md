# Evaluator rubric

Score each 0 (missing), 1 (partial) or 2 (solid). Accept at 10 or more with no 0. Revise at 6–9 or any 0. Block below 6 or for any product-rule break.

| Dimension | 2 means |
|---|---|
| Correctness | Every verification step is met, checked by reading the tests, not just by their passing |
| Verification | `pnpm verify` and `pnpm e2e` pass; evidence is recorded with commands and counts; screenshots compared |
| Scope | Nothing beyond the steps was built; out-of-scope ideas went to the tech debt tracker |
| Reliability | Bad input is refused with clear errors; no flaky waits; deterministic where the product needs it |
| Maintainability | Layers respected, files small, names clear, no dead code |
| Handoff | progress.md, feature_list.json and AGENTS.md "Current work" are up to date; the tree is clean |
