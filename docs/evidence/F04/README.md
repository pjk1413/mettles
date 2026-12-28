# F04 verification

- `pnpm verify` passed with 243 tests, successful builds, and startup checks. `pnpm e2e` passed 14 browser tests.
- Loopback fixtures covered authoritative agreement, disagreeing records, no answers, and a name server with a private address. The healthy case verified independent nonrecursive queries and captured record sets. Different UTF-8 TXT records stayed distinct, and invalid byte sequences produced an unknown snapshot.
- Checked server name, trust, and expiration over fixture TLS, including the expired, five-day and twenty-day cases and the exact 14- and 30-day boundaries.
- Checked HTTP-to-HTTPS, HTTP-to-HTTP, loops, eleven hops, response codes, connection refusal, a timeout, and no address. The checker route returned status codes, certificate values, hop details, and record sets.
- Provider tests covered each listed provider and rejected look-alike names using the registrable domain.
- Changing the certificate problem threshold from 14 to 4 days made the five-day fixture fail. The original threshold was restored.
- No browser screen changed. The approved CheckDomain screen informed the response data. F07 renders it.
