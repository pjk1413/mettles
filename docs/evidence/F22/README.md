# F22 verification

- `pnpm verify` passed 435 tests across 44 files, the builds, and startup checks. `METTLES_F22_CAPTURE=1 pnpm e2e` passed all 94 browser tests.
- The Account browser journey saved the report name and the Chicago time zone, then requested email confirmation. Opening the link left the old address in place. Submitting the confirmation updated the address, invalidated old sessions and sent a notice to the previous address. The link carried no indexing or referrer information to other pages.
- Changing the password rotated the session, and the same browser could sign out and back in with the new password. Core tests covered both password change and password reset expiring earlier email-change links.
- Downloading from Account produced `mettles-data.json` with the new address, workspace preferences, sites and job history. It excluded raw credentials, the private job, alert and report keys, the webhook address and signing key, and encrypted delivery payloads. The database-backed inventory test followed ownership through foreign keys and compared the export keys with all owned tables.
- The delete confirmation required the current email. The fake payment failure left the account, plan and report in place and showed a clear message. The core test observed the intact session and report inside the cancellation call, then verified them again after that call failed.
- After a successful cancellation and deletion, the old session and data download stopped working. The alert action, job ping and public report each returned 404. The workspace no longer had monitors, an outgoing webhook, or queued deliveries. A database scan checked every table for deleted identifiers while another workspace’s report remained available.
- A failed fake Auth deletion left the local account closed. The worker retried the removal at the next scheduled attempt. A provider sign-in assertion held until the retry completed could not recreate the account. The browser signed up again with the same email and got a fresh account ID.
- Removing the stop after payment cancellation failed made the cancellation test see a deleted account. The stop was restored before full verification.

| Screen | Phone | Desktop |
|---|---|---|
| Account | [390 px](Account-phone.png) | [1280 px](Account-desktop.png) |
| States2 deletion confirmation | [390 px](States2-phone.png) | [1280 px](States2-desktop.png) |

Compared both layouts with the approved Account page and deletion confirmation. The captures use one proved fixture site, a fixture email address and an IANA zone label.
