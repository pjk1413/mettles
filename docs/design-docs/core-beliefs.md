# Core beliefs

- The repo is the only memory. If it isn't written here, the next session won't know it.
- Small, boring, well-documented tools beat clever ones. Prefer the framework's normal way.
- Parse at the edges, trust inside. Data from requests, DNS, web pages, webhooks and the database is validated once with zod or a parser.
- A false alarm costs more trust than a late one. When unsure, look again.
- Every outside service has a fake, so everything can be tested on a laptop with no keys and no internet.
- Errors say what happened and what to do next, for customers and for agents.
- Scope is set by the verification steps, not by imagination. The first Concourse C attempt spent two days hardening cases nobody asked for.
