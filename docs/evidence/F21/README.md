# F21 verification

- `pnpm verify` passed 428 tests across 43 files, the builds, and startup checks. `pnpm e2e` passed all 92 browser tests.
- An Agency owner saved the name for reports in Account, opened Reports from the site page, selected sections and created a link. The browser copied the actual URL and opened it in a fresh, signed-out context.
- The public response returned `noindex, nofollow` and `Referrer-Policy: no-referrer`. It identified the agency and the selected site and explained the limit of inbox checks. Both the HTML and data tests checked that private addresses, redirect URLs, job data and other sites were absent. A confirmed outage stayed visible as a problem.
- Cancelling confirmation kept the link working. Confirming, removing a site and downgrading each made the relevant link return the same 404 as a guessed key. A sibling site’s report stayed available when the first site was removed.
- Solo saw the Agency requirement. Replaying the real create request with the remaining site's ID returned the plan message and added no report. Core tests checked cross-workspace ownership and confirmed that storage kept a digest and sealed copy.
- Removing the public read’s Agency gate made the downgrade test fail. The gate was restored before full verification.
- The print test produced Letter and A4 PDFs from a fixture with 24 history entries. PDFKit counted each row’s title and explanatory cell on the same printed page. Letter printed two pages with 6 and 18 complete rows. A4 printed three pages with 5, 15 and 4 complete rows.

| Screen | Phone | Desktop |
|---|---|---|
| Reports | [390 px](Reports-phone.png) | [1280 px](Reports-desktop.png) |
| ClientReport | [390 px](ClientReport-phone.png) | [1000 px](ClientReport-desktop.png) |
| States2 unavailable report | [390 px](States2-phone.png) | [1280 px](States2-desktop.png) |

[Letter print](ClientReport-Letter.pdf) · [A4 print](ClientReport-A4.pdf)

Compared the report list, section controls, public report layout and unavailable message with the approved designs. The captures show one active fixture report and only its selected checks. The public report includes the actual Account name and uses fixed summaries in place of private destination values.
