# F20 verification

- `pnpm verify` passed 424 tests across 42 files, the builds, and startup checks. `METTLES_F20_CAPTURE=1 pnpm e2e` passed all 90 browser tests.
- AddForm read the fixture page, showed the synthetic answers, saved the selected form and collected its daily time. AddFormProve led to the real DNS proof flow, which returned to the same form. The first signed fixture lead reached the displayed address and appeared in history.
- The phone and desktop browser runs recorded every fixture request. The unproved phase had only the two page reads. After proof, the first test, both missed attempts and the recovery each made one submission. Proof loss left the request log unchanged while a daily test was due.
- The checker exercised URL-encoded POST, multipart with a 303 response, fresh hidden and cookie values, a select and required checkbox, GET parameters, and the second form on a page. It refused CAPTCHA, upload, payment, script-only and unmarked forms. A cross-host action and redirect made no request to the other host.
- Inbound tests rejected unsigned, altered, expired-signature, wrong-key, wrong-address, early and late messages. An earlier test’s key could not satisfy the current test at the same address. A timely, correctly signed lead matched only once. Inspecting the stored test and receipt found only digests, state and timestamps.
- A controlled clock left the first attempt waiting for ten minutes, scheduled the confirmation for minute 15, and queued one EmailForm only when the second wait ended. A page-load failure recorded **Couldn’t test** and sent no new alert. The manual recovery closed the issue and sent one recovery notice.
- Two concurrent manual calls and a lost checker acknowledgement after the fixture received a submission produced a single send for that reservation. Its result became unavailable when the reservation expired. Removing the inbound deadline predicate made the late-arrival assertion fail. The predicate was restored before the full checks.
- The account tests covered Solo’s two forms and Agency’s twenty, workspace ownership, a refreshed fingerprint after an in-place form change, edits, pause and stop. The browser linked the open issue from To fix and SiteCedar, showed the last good test in Recent changes, and returned 404 after stop.

| Screen | Phone | Desktop |
|---|---|---|
| AddForm | [390 px](AddForm-phone.png) | [1280 px](AddForm-desktop.png) |
| AddFormProve | [390 px](AddFormProve-phone.png) | [1280 px](AddFormProve-desktop.png) |
| FormDetail | [390 px](FormDetail-phone.png) | [1280 px](FormDetail-desktop.png) |
| EditForm | [390 px](EditForm-phone.png) | [1280 px](EditForm-desktop.png) |
| SiteCedar | [390 px](SiteCedar-phone.png) | [1280 px](SiteCedar-desktop.png) |
| EmailForm | [390 px](EmailForm-phone.png) | [680 px](EmailForm-desktop.png) |
| States2 form page unavailable | [390 px](States2-phone.png) | [1280 px](States2-desktop.png) |

The captures use fixture addresses and the real current state. The setup table wraps the full fixture address on phones, and the browser checks that it fits the viewport. SiteCedar shows existing check readings and the form entry point. Client report creation is scheduled for F21. States2 is represented by the form history row with the page-load reason.

[Phone request log](requests-phone.json) · [Desktop request log](requests-desktop.json)
