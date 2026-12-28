# F05 verification

- `pnpm verify` passed with 271 tests, successful builds, and startup checks. `pnpm e2e` passed all 14 browser tests. The offline frozen install also passed.

- The loopback fixture yielded the expected 60 results in order across five hosts. The tests checked 200 unique links, skipped paths and customer exclusions, HEAD and GET behavior, repeated 5xx, private destinations, and the two-connection limit through shared redirects and simultaneous checks.
- A page without links, a non-HTML page, and a page larger than 2 MB each produced its own result code.
- HTTPS fixtures covered each missing header, CSP frame protection, HSTS duration, and a group of missing headers counted as a single problem. A large body did not hide available headers or a confirmed 404.
- Temporarily increasing the per-host limit from two to three caused the shared redirect test to observe three requests and fail. The limit was restored.
- No browser screens changed. The approved CheckLinks and CheckSecurity screens informed the result fields. F07 renders them.
