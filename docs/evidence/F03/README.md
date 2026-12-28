# F03 verification

- `pnpm verify` passed with 198 tests, successful builds, and startup checks. `pnpm e2e` passed all 14 browser tests.
- `tests/fixtures/mail-cases.ts` has 68 labeled examples covering SPF, MX, DMARC and DKIM, including nested SPF at 10 and 11 lookups, split TXT, null MX, inherited subdomain policy, and the RSA key-length boundaries.
- Loopback DNS exercised 13 lookup positions in a working mail check. A timeout and a SERVFAIL at each position produced 26 unknown findings for the affected record.
- The authenticated checker route returned the four findings and rejected malformed selectors before DNS. No selector produced no DKIM lookup. Oversized TXT, a loop, control characters, and HTML each produced a bounded finding.
- Raising SPF's limit from 10 to 11 made the 11-lookup case fail. Restoring the limit returned the suite to green.
- No browser screen changed. The approved Result design informed the raw records and part codes. F07 renders them.
