# F16 verification

- `pnpm verify` passed 373 tests across 35 files, builds, and startup checks.
- `pnpm e2e` passed all 82 tests. Compared SiteNorth and Security with the approved screens at 390 px and 1280 px, including the stacked mobile table and the site’s Security row.
- The site showed five of six headers in place and linked to the Security page. That page presented six rows with individual statuses and explanations. Keyboard focus moved from the site link to Check now with a visible outline.
- Check now fetched new headers over the fake HTTPS service and updated the table. Confirmation at four minutes grouped the removed content-type protection, shorter HSTS and looser frame protection in one issue with before and now values. An absent Permissions-Policy did not contribute to the issue.
- The default-off email setting left the issue visible and the fake inbox quiet. After opt-in, two worker ticks delivered one email containing the three changes. Ownership checks also covered the new Security route.
- A manual request to the local worker returned 401 without its token. The authorized request returned 200 and checked one due site, storing six header readings.
- Core tests covered failed reads, the confirmation boundary, recovery, newly added headers, and narrowing and widening frame rules. Removing the comparison for a shorter HSTS lifetime made the regression test fail. The comparison was restored.
- The tech debt tracker records the case where a customer enables security email after the pending event has aged out of plan history.

| Screen | Phone | Desktop |
|---|---|---|
| Site health summary | [390 px](SiteNorth-phone.png) | [1280 px](SiteNorth-desktop.png) |
| Security headers | [390 px](Security-phone.png) | [1280 px](Security-desktop.png) |
| Confirmed header change | [390 px](SiteNorth-change-phone.png) | [1280 px](SiteNorth-change-desktop.png) |
