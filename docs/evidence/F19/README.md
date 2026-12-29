# F19 verification

- `pnpm verify` passed 405 tests across 40 files, builds, and startup checks. `pnpm e2e` passed all 88 tests.
- Compared the Prove layout, the proof list on Account, and the corresponding verification status from States2 at 390 px and 1280 px.
- The normal site-settings entry created an owned proof via an authenticated POST. Opening Prove directly showed a start action and did not begin a scan. The page provided DNS and file instructions, working copy buttons, keyboard focus and Check now.
- Two workspaces watched the same domain. The first workspace’s TXT value could not verify the second, while the other workspace’s file could. The raw proof records and service gate remained scoped to the owning workspace and site.
- The checker accepted exact TXT and file values independently. It checked parent TXT records, kept the file tied to the site, rejected strict parent and cross-registrable file redirects, and preserved proof when the network guard refused a lookup.
- The clock tests covered the fixed ten-minute slots, the three-day cutoff, a new request, an overlapping expired lease, a successful weekly check after a miss, and two scheduled misses at least a week apart. The owner received one proof notice and one loss notice. Form-check eligibility ended with the proof.
- Account displayed each workspace’s proof status. The browser verified a manual miss while an existing proof stayed active, loss after the second weekly miss, and the other workspace’s independent active proof.
- Removing the parent TXT lookup made the regression fail, and the lookup was restored.
- A manual request to the local checker found the matching HTTPS file and returned missing for another value.

| Screen | Phone | Desktop |
|---|---|---|
| DNS and file instructions | [390 px](Prove-phone.png) | [1280 px](Prove-desktop.png) |
| Proved sites on Account | [390 px](Account-phone.png) | [1280 px](Account-desktop.png) |
| Lost proof | [390 px](States2-phone.png) | [1280 px](States2-desktop.png) |
