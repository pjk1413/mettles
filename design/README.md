# Design

Approved by Patrick on December 27, 2026. `screens/` holds each screen as plain HTML, `images/` a picture of it at desktop and phone width. The HTML shows the result to match; it is not code to copy in (its styles are inline and its data is sample data).

Emails are 680 px wide, the client report 1000, everything else 1280. Phone pictures are 390 wide. `symbols/` has the tool drawings. `fonts/` serves only these files; the app gets its fonts from `@fontsource`.

| Address in the app | Screens | Feature |
|---|---|---|
| `/` | Main | F01, F06 |
| `/watch`, `/pricing`, `/support`, `/privacy`, `/terms` | Watch, Pricing, Support, Privacy, Terms | F01 |
| `/notify`, `/notify/done` | Notify, NotifyDone | F01 |
| `/guides/spf`, `/dkim`, `/dmarc`, `/mx` | GuideSPF, GuideDKIM, Guide, GuideMX | F08 |
| `/r/{key}` while running, then the summary | Checking, CheckAll | F06 |
| `/r/{key}/mail`, `/domain`, `/links`, `/security` | Result, CheckDomain, CheckLinks, CheckSecurity | F07 |
| `/signup`, `/signup/sent`, `/signin`, `/forgot`, `/forgot/sent`, `/reset` | Signup, VerifySent, SignIn, Forgot, ResetSent, Reset | F09 |
| `/plan`, `/plan/done` | Plan, PlanDone | F10 |
| `/app` with no sites | Welcome | F11 |
| `/app` | Overview | F13 |
| `/app/sites`, `/add`, `/remove` | Dashboard, AddDomains, RemoveSites | F11 |
| `/app/sites/{domain}` | Domain (mail), SiteCedar (form), SiteMill (job), SiteBright (certificate), SiteOak (DMARC), SiteFern (links), SiteNorth (healthy), SiteTidewater (healthy, some links unchecked) | F13 |
| `/app/sites/{domain}/links`, `/links/add` | LinkPage, AddPage | F15 |
| `/app/sites/{domain}/security` | Security | F16 |
| `/app/jobs`, `/add`, `/{id}`, `/{id}/edit` | Jobs, AddJob, JobDetail, EditJob | F17 |
| `/app/sites/{domain}/prove` | Prove | F19 |
| `/app/sites/{domain}/forms/add`, `/{id}`, `/{id}/edit` | AddForm, AddFormProve, FormDetail, EditForm | F20 |
| `/app/reports`, public `/report/{key}` | Reports, ClientReport | F21 |
| `/app/settings/alerts`, `/connect`, `/billing`, `/account` | Alerts, Connect, Billing, Account | F14, F18, F10, F22 |
| Emails and Slack | Email (DNS or mail change), EmailForm, EmailJob, EmailLinks, EmailCert, EmailFixed, EmailPayment, EmailVerify, EmailReset, SlackAlert | F09, F10, F14 to F20 |
| Empty, error, limit and confirmation messages | States, States2 | each feature, checked in F23 |
