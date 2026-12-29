# Tech debt and ideas tracker

Things noticed but deliberately not built. One line each. Patrick decides what becomes a feature.

| Date | Feature | Item |
|---|---|---|
| 2026-12-28 | F06 | Verify the trusted client-address header on Patrick’s production ingress before opening the public endpoint. |
| 2026-12-28 | F09 | Confirm deployment access logs omit the query string on emailed account-link routes. |
| 2026-12-28 | F15 | Revisit a dismissed recovery email when the same link issue reopens and recovers again that day. |
| 2026-12-28 | F16 | Preserve a pending security notification separately from history when a still-open issue outlives the plan’s history window. |
| 2026-12-28 | F17 | Include multiple job recoveries held in the same quiet-hours window in the shared alert summary. |
| 2026-12-29 | F18 | Define a Slack summary and a compatible webhook format for multiple notifications held during the same quiet-hours window. |
| 2026-12-29 | F18 | Reconcile a recovery with an opening that was already in flight and acknowledged only after the issue recovered. |
| 2026-12-29 | F20 | Reconcile a timely inbox arrival whose webhook is delayed until after the deadline has been processed, without clearing a newer attempt. |
| 2026-12-29 | F20 | Provide navigation for older form runs within retained plan history. |
| 2026-12-29 | F22 | Attribute historical alert delivery metadata left behind by an already-removed recipient when its original workspace can be established. |
| 2026-12-29 | F22 | Cancel passive checker requests already in flight when a workspace is deleted. Their results currently have nowhere to persist after deletion. |
| 2026-12-29 | F23 | Redact query parameters in framework-level diagnostics when a request fails before it can load the page. |
