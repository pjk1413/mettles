# F14 verification

- `pnpm verify` passed 359 tests across 33 files, builds and startup checks. `pnpm e2e` passed all 78 browser tests.
- The browser confirmed an address without a signed-in session, showed that opening the link alone leaves the address pending, and enforced Solo’s two-recipient limit. Test mail arrived only at the confirmed address. Security header alerts started off.
- A real fixture MX change went through two worker ticks and delivered one alert, with the before and now values. Restoring the fixture delivered one recovery. The browser also opened a seven-day certificate reminder, confirmed “This was expected” for that issue, and stopped future mail for the chosen recipient.
- Grouping tests combined same-site mail and DNS changes and sent one digest per confirmed recipient for 40 sites. The sender used the name from a known DNS provider. A muted kind kept its open issue visible.
- Overlapping workers queued each change once. A failed provider attempt was retried. A simulated stop after the fake provider accepted the email reused the same key and left one delivered copy.
- Quiet hours deferred weekly alerts across midnight and both occurrences of a repeated clock hour. Urgent mail went out at once. Held recoveries and new issues went out together. A problem that recovered before any email was sent produced no recovery notice. Disabling the quiet hold queued two emails where the test expected only the urgent one. The hold was restored.
- When two of three monitored sites went down together, the worker logged the failure count, held alert retries, and rescheduled by the next five-minute tick. An older sample did not release the hold. The next known recovery produced no email. One confirmed outage among the three queued normally.
- The GitHub run starts with no `.cache` directory. The fake-mail suite now creates its fixture directory before running. All eight alert delivery tests passed locally with an absent `.cache`.
- Compared the Alerts settings and three email layouts with their approved references. The email captures are 390 px on phone and 680 px on desktop.

| Screen | Phone | Desktop |
|---|---|---|
| Alert settings | [390 px](Alerts-phone.png) | [1280 px](Alerts-desktop.png) |
| New alert | [390 px](Email-phone.png) | [680 px](Email-desktop.png) |
| Certificate reminder | [390 px](EmailCert-phone.png) | [680 px](EmailCert-desktop.png) |
| Recovery alert | [390 px](EmailFixed-phone.png) | [680 px](EmailFixed-desktop.png) |
