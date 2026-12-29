# F23 verification

- `pnpm verify` passed 435 tests across 44 files, the builds, and startup checks. `pnpm e2e` passed all 102 browser tests.
- The matrix matched the 52 implemented page patterns. Including result tabs and long-name variants, it checked 65 page instances at each of 320, 390 and 1280 px. Axe found no violations. The matrix checked overflow, clipped text and 44 px phone targets.
- The keyboard journey ran a free check, signed up and paid, added a site, fixed a real fixture MX issue and added a job. It checked the visible focus ring, focus returning to an invalid field and focus moving to the review after form submission.
- The state tests held the local sites query to show loading, used an isolated fake web server with an unavailable database, and exercised the refused form, missing proof and unavailable DMARC states. Existing feature journeys covered the other approved states.
- The crawl visited same-app destinations and checked visible control wiring. The interaction map links the real browser tests for state-changing buttons. The browser and source checks matched bracketed wording to the registry.
- The original audit found overflowing job names, narrow site back links, undersized phone controls and accessibility errors in headers, landmarks and status markup. The full audit passed after those corrections. Removing the pricing table’s accessible header in an isolated browser produced the expected axe failure.
- Compared 69 approved screens at both widths. The browser captures use the fixture’s actual checks, eligibility and row counts. The three email frames renewed in this pass are 680 px on desktop.

[State index](states.md) · [Screen comparison](screens.md) · [Interaction coverage](interactions.md)
