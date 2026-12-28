# F02 verification

- `pnpm verify` passed with 96 tests, the builds, and startup refusal checks. A separate production checker process with DNS resolvers disabled also refused the fixture name before lookup.
- `pnpm e2e` passed all 14 browser tests. F02 has no user-facing screen.
- Loopback DNS, HTTP and HTTPS tests checked denied literals and ports, mixed DNS answers, private redirects, and a changing DNS answer. The permitted connection made one A query and one AAAA query and used the original Host and SNI.
- The tests covered DNS retry and truncation, certificate inspection without an HTTP request, byte limits on raw and decompressed responses, header and total deadlines, redirect limits, and socket cleanup.
- Temporarily removing the all-address validation changed a mixed DNS answer from refused to a completed fixture request. The corresponding test failed. Restoring validation returned the suite to green.
- Review fixes covered the IPv6 global-unicast range, UDP connection error cleanup, and a reachability probe that preserves HTTP errors without calling them passing findings.
