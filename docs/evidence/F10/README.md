# F10 verification

`./init.sh` ran `pnpm verify` with 312 tests passing. `pnpm e2e` passed 64 browser tests.

- The browser chose Agency, waited on a separate confirmation page, completed the fake payment, and saw confirmation without reloading. Changing the plan field at payment did not change the plan held by the provider.
- Billing showed usage, opened a fake receipt, and scheduled cancellation. A second account received the same 404 for another workspace's checkout and receipt as for an unavailable record.
- Stripe SDK tests used fixture signatures and a localhost API for Checkout, the Customer Portal, invoices, and changes to the subscription. All 24 orders of creation, paid, failed, and canceled events reconciled to the current provider state. Duplicate and invalid events had no effect.
- The failed-payment fixture sent one email, retained access up to the three-day deadline, paused at the deadline, and resumed on payment. Cancellation retained access to the end of the paid term.
- The data-layer test sent 20 simultaneous writes for the last Solo site slot. Exactly one succeeded. Increasing the allowance temporarily let all 20 succeed and failed the test. After restoring the check, the two overages in the downgrade fixture were 37 sites and one form.
- The startup checks rejected live-shaped Stripe keys while paid signup was off and rejected paid signup without a reviewer. The browser replayed a real checkout form on the closed instance and landed on the launch list. Portal, fake completion, and downgrade were refused by the billing service.

Screens compared with the approved designs at 390 px and 1280 px. Counts and dates reflect the test workspace. The grace and pause screenshots use saved provider-state fixtures.

| Screen | Phone | Desktop |
|---|---|---|
| Choose a plan | [Plan](Plan-phone.png) | [Plan](Plan-desktop.png) |
| Payment confirmation | [PlanDone](PlanDone-phone.png) | [PlanDone](PlanDone-desktop.png) |
| Billing | [Billing](Billing-phone.png) | [Billing](Billing-desktop.png) |
| Payment failed | [Grace](PaymentGrace-phone.png) | [Grace](PaymentGrace-desktop.png) |
| Watching paused | [Paused](PaymentPaused-phone.png) | [Paused](PaymentPaused-desktop.png) |
| Payment email | [EmailPayment](EmailPayment-phone.png) | [EmailPayment](EmailPayment-desktop.png) |
