#!/usr/bin/env bash
# Sets up and verifies the repo. Run at the start of every session.
# RUN_START_COMMAND=1 ./init.sh also starts the site afterwards.
set -euo pipefail
cd "$(dirname "$0")"

INSTALL_CMD="pnpm install --frozen-lockfile"
VERIFY_CMD="pnpm verify"
START_CMD="pnpm dev"

echo "Working in $(pwd)"
command -v node >/dev/null || { echo "Install Node 24 or 22."; exit 1; }
case "$(node -p 'process.versions.node.split(".")[0]')" in 22|24) ;; *) echo "Node 22 or 24 is required; you have $(node -v)."; exit 1;; esac
command -v pnpm >/dev/null || corepack enable

[ -f .env.local ] || { cp .env.example .env.local; echo "Created .env.local from .env.example."; }
set -a; . ./.env.local; set +a

# Homebrew keeps postgresql@17 off the PATH.
command -v psql >/dev/null || for dir in /opt/homebrew/opt/postgresql@17/bin /usr/local/opt/postgresql@17/bin; do [ -x "$dir/psql" ] && PATH="$dir:$PATH"; done
command -v psql >/dev/null || { echo "Postgres is missing. On the Mac: brew install postgresql@17 && brew services start postgresql@17"; exit 1; }

# Creates the local role and the two local databases the first time. It never touches any other database.
if ! psql "$DATABASE_URL" -Atc 'select 1' >/dev/null 2>&1 || ! psql "$TEST_DATABASE_URL" -Atc 'select 1' >/dev/null 2>&1; then
  case "$DATABASE_URL$TEST_DATABASE_URL" in *@localhost:5432/mettles*@localhost:5432/mettles_test) ;; *) echo "Cannot reach DATABASE_URL or TEST_DATABASE_URL. Check .env.local."; exit 1;; esac
  psql -d postgres -Atc 'select 1' >/dev/null 2>&1 || { echo "Postgres isn't running. On the Mac: brew services start postgresql@17"; exit 1; }
  psql -d postgres -Atc "select 1 from pg_roles where rolname='mettles'" | grep -q 1 || psql -d postgres -qc "create role mettles login password 'mettles'"
  for name in mettles mettles_test; do
    psql -d postgres -Atc "select 1 from pg_database where datname='$name'" | grep -q 1 || createdb -O mettles "$name"
  done
fi

$INSTALL_CMD
git config core.hooksPath .githooks
[ -n "${PW_CHROMIUM_PATH:-}" ] || pnpm exec playwright install chromium >/dev/null 2>&1 || echo "Could not install Playwright's Chromium. Set PW_CHROMIUM_PATH in .env.local to a local Chromium."
if [ -z "$(psql "$DATABASE_URL" -Atc "select to_regclass('public.launch_list')")" ]; then pnpm db:reset; else pnpm db:migrate; fi
$VERIFY_CMD

echo
pnpm --silent next | head -4
echo
echo "Ready. Start the site with: $START_CMD"
if [ "${RUN_START_COMMAND:-0}" = 1 ]; then exec $START_CMD; fi
