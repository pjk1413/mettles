---
name: drive-browser
description: Look at a screen in a real browser and compare it with the approved design.
---
# Drive the browser

1. `pnpm build` and run the browser tests, or use `pnpm dev`.
2. Take screenshots at 390 × 844 and 1280 × 900, for example `pnpm exec playwright screenshot --full-page --viewport-size=390,844 http://localhost:3100/pricing docs/evidence/F01/pricing-phone.png`.
3. Open each next to its picture in `design/images/` (`design/README.md` says which) and compare layout, type, color, spacing and words. Fix real differences. A person should see the same design; pixel perfection is not the bar.
4. Tab through the page. Focus must be visible and in a sensible order.
5. Save final screenshots under `docs/evidence/<id>/`, no more than needed, and list them in the evidence.
