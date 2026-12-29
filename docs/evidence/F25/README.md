# F25 Final acceptance

- [Acceptance proof for M01–M21](acceptance.md) links the named existing tests and the final product review findings.
- [Planted fault proof](mutations.md) records 10 caught mutations, each checked against its own passing baseline in a disposable source copy.
- [Screen comparison](screens.md) covers the changed public and private summaries and the new recipient links at 390 and 1280 px.
- The independent whole-product review found seven issues and a Slack retry gap. Regression tests cover all of those findings and the follow-up change review scored the corrected changes 8/8 on the technical axes.

## Release checks

`pnpm verify` passed 448 tests across 45 files, the production build and 78 named startup refusals. The branch's locked inputs and earlier migrations passed their checks. Gitleaks scanned committed history, the tracked source snapshot and browser assets with full redaction and the [documented fixture exclusions](../F24/fixture-fingerprints.txt). The production dependency audit found no known vulnerabilities.

The release rehearsal cloned main at `8c12f1d` into a fresh checkout using the local Git repository. It started with no workspace dependencies, build, or environment file. `./init.sh`, a separate `pnpm verify` and `pnpm e2e` all passed. The browser run passed all 106 tests and the checkout stayed clean. The four focused phone and desktop cases passed the eight-alert journey and the unknown link-page regression.

[Main candidate CI](https://github.com/pjk1413/mettles/actions/runs/52513120853)
