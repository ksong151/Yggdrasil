#!/bin/bash
# pnpm run setup: install deps, create .env, start Postgres, migrate, seed.
# (Plain `pnpm setup` is a pnpm built-in, so this must be run as `pnpm run setup`.)
set -euo pipefail
cd "$(dirname "$0")/.."
export NEXT_TELEMETRY_DISABLED=1

echo "==> Installing dependencies"
pnpm install --frozen-lockfile

if [ ! -f .env ]; then
  echo "==> Creating .env from .env.example (with a fresh AUTH_SECRET)"
  secret=$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")
  sed "s|^AUTH_SECRET=.*|AUTH_SECRET=${secret}|" .env.example > .env
fi
DATABASE_URL="${DATABASE_URL:-$(grep '^DATABASE_URL=' .env | cut -d= -f2-)}"
export DATABASE_URL

# TCP check against DATABASE_URL's host:port; needs only Node.
pg_up() {
  node -e '
    const u = new URL(process.env.DATABASE_URL);
    const s = require("net").connect(Number(u.port || 5432), u.hostname);
    s.on("connect", () => process.exit(0)); s.on("error", () => process.exit(1));
    setTimeout(() => process.exit(1), 1000);'
}

if ! pg_up; then
  echo "==> Starting Postgres"
  if command -v service >/dev/null 2>&1 && service postgresql start >/dev/null 2>&1; then
    echo "    started system Postgres"
  elif command -v docker >/dev/null 2>&1; then
    docker compose up -d --wait db
  else
    echo "Postgres isn't reachable at DATABASE_URL and neither 'service' nor 'docker' is available." >&2
    echo "Start Postgres 16 yourself (see docs/alpha/RUN_LOCALLY.md) and re-run." >&2
    exit 1
  fi
  for _ in $(seq 1 30); do pg_up && break; sleep 1; done
  pg_up || { echo "Postgres didn't start within 30s; see docs/alpha/RUN_LOCALLY.md." >&2; exit 1; }
fi

# A system Postgres (not the compose one) may not have the catalog role/database yet.
if command -v psql >/dev/null 2>&1 && ! psql "$DATABASE_URL" -tAc 'SELECT 1' >/dev/null 2>&1; then
  echo "==> Creating the catalog role and database"
  if [ "$(id -u)" = "0" ] && id postgres >/dev/null 2>&1; then
    as_pg() { su postgres -c "$1"; }
  else
    as_pg() { bash -c "$1"; }
  fi
  as_pg "psql -d postgres -tAc \"SELECT 1 FROM pg_roles WHERE rolname='catalog'\" | grep -q 1 \
    || psql -d postgres -c \"CREATE ROLE catalog LOGIN PASSWORD 'catalog' CREATEDB\""
  as_pg "psql -d postgres -tAc \"SELECT 1 FROM pg_database WHERE datname='catalog'\" | grep -q 1 \
    || createdb -O catalog catalog"
fi

echo "==> Migrating"
pnpm db:migrate
echo "==> Seeding fixture data"
pnpm seed
echo "==> Done. Start the app with: pnpm dev"
