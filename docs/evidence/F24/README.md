# F24 Ready to deploy

## Production and operations

- The standalone web and bundled worker each refused 37 bad production configurations by name. The checker refused four, and the built checker returned a refusal for the fixture address with DNS disabled. With the production gate's legal-text check removed in a scratch copy of the worker bundle, the paid-start assertion failed.
- The container rehearsal builds all three Dockerfiles, checks each runtime UID, and rejects database code or configuration in the checker image. Web and worker use PostgreSQL on an isolated Docker network, with a stub identity response and the real production checker. It requires the web to persist the security result and the worker to persist the other three.
- The local rollback rebuilt F23 commit `63f4fc0b2944`. All three previous services answered health checks. The old web rendered its homepage and created a check after the current migrations.
- The PostgreSQL restore rehearsal compared a single source snapshot with a new database in a private cluster. It matched 40 tables, including the Drizzle journal, and 567 rows. Each comparison checked the row count and a digest of ordered, complete rows. The source and the restore were local test databases.

[Deployment checklist](../../DEPLOY.md) · [Operations runbook](../../OPERATIONS.md)

## Repository checks

- `pnpm audit --prod` found no known vulnerabilities.
- Gitleaks 8.30.1 scanned the tracked snapshot and all reachable history with full redaction. The first scans flagged two fixture records: the public DKIM record used by the mail tests and the intentionally published TLS key for the loopback-only `alpha.example` and `beta.example` fixtures. The final scans found no leaks with [the exact fixture fingerprints](fixture-fingerprints.txt) excluded. Neither source file nor the history was modified for the scan.
- There are no changed screens in this feature.
