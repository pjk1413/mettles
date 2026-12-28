# Mettles

Little tools. Less trouble. Checks for mail records, DNS, certificates, links, security headers, forms and jobs, with alerts that explain the fix.

- Agents and developers: start with [AGENTS.md](AGENTS.md).
- What it is and why: [docs/product/PRODUCT.md](docs/product/PRODUCT.md), [HARNESS_SPEC.md](HARNESS_SPEC.md).
- Progress: `pnpm next`, [progress.md](progress.md), [feature_list.json](feature_list.json).
- To start the build: [docs/GOALS.md](docs/GOALS.md).

```bash
./init.sh     # install, set up Postgres, run every check
pnpm dev      # http://localhost:3100
```

Needs Node 24 or 22 and Postgres (on a Mac: `brew install postgresql@17 && brew services start postgresql@17`).
