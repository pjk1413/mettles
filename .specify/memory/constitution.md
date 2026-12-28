# Constitution

1. **The simplest thing that meets the steps.** Handle the cases the steps and product docs name, plus obvious bad input. Write other doubts in `docs/exec-plans/tech-debt-tracker.md` and move on.
2. **Product rules never bend.** Say only what was tested. "Couldn't check" is never a failure or a pass. Never change anything of the customer's. No false alarms.
3. **Evidence or it didn't happen.** A feature passes only with its verification output recorded.
4. **One feature at a time,** committed when green.
5. **Customers stay separate, and strangers' addresses stay in the checker.** Security is what `docs/product/SECURITY.md` asks for, tested, and no more.
6. **Accessible and fast.** WCAG 2.2 AA, touch targets of 44 px or more, visible focus, and Largest Contentful Paint under 2.5 s on public pages.
7. **Fakes first.** Everything can be built and tested on a laptop with no keys and no internet.
