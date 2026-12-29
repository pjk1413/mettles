# F17 verification

- `pnpm verify` passed 387 tests across 37 files, builds, and startup checks. `pnpm e2e` passed all 84 tests.
- Compared Jobs, AddJob, JobDetail, EditJob, SiteMill, EmailJob and the missing-address state in States2. The real check-in command is omitted from screenshots.
- Add, edit, rotate, pause, resume and delete were checked through job screens and owned service calls. The full address appeared in the creation or rotation response. Detail and reload showed only its prefix. The old address returned 404 after rotation and the replacement returned 404 after deletion.
- The local ping endpoint returned 200 for GET, HEAD and POST, and 404 for an unknown key. The unknown key left check-in state and rate counters untouched. The 1,001-job browser fixture exercised the 200 ms bound for each method. Parallel pings confirmed the ten-per-minute limit and its reset.
- With 1,001 jobs, GET, HEAD and POST took 5, 3 and 4 ms in the phone run and 8, 3 and 4 ms in the desktop run.
- A fake site job started watching after its first check-in. Its overdue issue appeared in Jobs, To fix and on the site. Two ticks sent one opening email. A fresh ping closed the issue and sent one fixed email for the delivered opening. Paused alerts and paused sites suppressed messages while check-ins still recorded.
- Controlled clocks covered daily and hourly schedules through both Chicago clock changes, weekly dates, the 31st in short months, a workspace time zone change, the grace deadline and the preceding interval’s midpoint. A fresh ping following more than 14 missed hourly runs did not reopen the issue.
- The job strip exposed 14 scheduled outcomes to screen readers. Extra pings did not displace them, and daily retention removed older activity. Solo allowed five concurrent job creations and refused the sixth. The route inventory and a second workspace verified job-page isolation.
- The mutation restored the old early-window calculation based on the following interval. The regression failed and the calculation was restored. A manual request to the running fake web service returned 200 for all three methods and 404 for an unknown address, with three recorded pings.
- The existing F11 keyboard test now waits for the destination URL and heading before pressing Tab. Its focus and outline assertions still exercise the same keyboard behavior.
- Main CI exposed equal timestamps for the opened and expected events in an older watching test. The test clock now advances one millisecond before the owner marks the change expected. The exact four-event assertion still verifies their order.
- The tech debt tracker records combining multiple job recoveries held in one quiet-hours window.

| Screen | Phone | Desktop |
|---|---|---|
| Jobs | [390 px](Jobs-phone.png) | [1280 px](Jobs-desktop.png) |
| Add job | [390 px](AddJob-phone.png) | [1280 px](AddJob-desktop.png) |
| Job details | [390 px](JobDetail-phone.png) | [1280 px](JobDetail-desktop.png) |
| Edit job | [390 px](EditJob-phone.png) | [1280 px](EditJob-desktop.png) |
| Site with an overdue job | [390 px](SiteMill-phone.png) | [1280 px](SiteMill-desktop.png) |
| Job alert email | [390 px](EmailJob-phone.png) | [680 px](EmailJob-desktop.png) |
| Deleted job | [390 px](States2-phone.png) | [1280 px](States2-desktop.png) |
