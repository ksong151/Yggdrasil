# Run the Catalog alpha locally

The alpha runs entirely on fixture data (`fixtures/orgs/acme`, a fictional
company) with a dev-only login. No GitHub account, API keys, or network
services are needed beyond package downloads.

## Prerequisites

- **Node 22.12+**: `nvm install 22 && nvm use 22` (or `brew install node@22`).
  CI and the Docker image use Node 22. Node 25 and later no longer include
  Corepack, so on those `pnpm` won't be found (see Troubleshooting).
- **pnpm 10**: `corepack enable` (uses the version pinned in `package.json`)
- **Postgres 16**, either way:
  - **Docker Desktop** (easiest). `pnpm run setup` starts the `db` service from
    `docker-compose.yml` for you if nothing is listening on port 5432.
  - **Homebrew**: `brew install postgresql@16 && brew services start postgresql@16`,
    then put its tools on your `PATH` (Homebrew doesn't, for versioned Postgres):
    `export PATH="$(brew --prefix postgresql@16)/bin:$PATH"`. Setup creates the
    `catalog` role and database with `psql`.
  - **Linux with apt Postgres**: run setup as root (it uses `su postgres`), or create
    the role yourself: `sudo -u postgres createuser -d -P catalog` (password `catalog`)
    and `sudo -u postgres createdb -O catalog catalog`. Or use Docker.

## From a fresh clone

```bash
git clone https://github.com/ksong151/Yggdrasil.git catalog
```

```bash
cd catalog
```

```bash
corepack enable
```

```bash
pnpm run setup
```

`pnpm run setup` installs dependencies, writes `.env` from `.env.example` (with
a fresh random `AUTH_SECRET`), starts Postgres if needed, applies migrations,
and seeds the fixture org. Use `pnpm run setup`, not `pnpm setup`: the latter
is a pnpm built-in that edits your shell profile instead.

If you'd rather start Postgres yourself first:

```bash
docker compose up -d --wait db
```

Then start the app:

```bash
pnpm dev
```

Open http://localhost:3000. You'll land on the sign-in page. Click **Sign in
as Demo User** (`demo@example.com`, a member of the `acme` org). This is the
dev-only login (`AUTH_DEV_MODE=1` in `.env`). It is refused in production, and
it turns itself off once GitHub sign-in is set up (see "Sync a real GitHub org"):
then the page shows only **Sign in with GitHub**. To see the demo org again, run
`AUTH_GITHUB_ID= AUTH_GITHUB_SECRET= pnpm dev`.

## What to look at (the screenshot list)

| # | Page | URL |
| --- | --- | --- |
| 1 | Sign-in | http://localhost:3000/signin |
| 2 | Catalog with a search | http://localhost:3000/orgs/acme?q=api |
| 3 | Service page (owners, deps, docs) | http://localhost:3000/services/acme.admin-console |
| 4 | Graph, focused on a node | http://localhost:3000/orgs/acme/graph?focus=acme.ui-kit&depth=2 |
| 5 | Graph, whole org | http://localhost:3000/orgs/acme/graph |

Try: press `/` on the catalog to jump to search, filter by owner
`@acme/fulfillment`, open `data-pipelines` (owner inferred from
`pyproject.toml`, flagged low confidence), and click nodes in the graph (first
click focuses, second click opens the service page).

## Retake the screenshots

The script signs in with the dev login, so run the app without GitHub sign-in
in another terminal (the empty values override `.env`):

```bash
AUTH_GITHUB_ID= AUTH_GITHUB_SECRET= pnpm dev
```

Then:

```bash
pnpm exec puppeteer browsers install chrome
```

```bash
pnpm screenshots
```

PNGs are written to `docs/alpha/` (1440×900). The script signs in through the
dev login, waits for real fixture data on each page, and exits non-zero if a
page shows an error or empty state.

## Sync a real GitHub org

Needs a GitHub App installed on the org (Contents: read, Metadata: read,
Organization members: read, and Actions: read for CI status). If you add a
permission after installing, accept it on the org (Settings → GitHub Apps →
Configure); until then each service with workflows shows "CI status
unavailable" and everything else still syncs. Add to `.env`, which is gitignored:

```
GITHUB_APP_ID=<App ID from the App's settings page>
GITHUB_APP_PRIVATE_KEY_PATH=/Users/<you>/.catalog/github-app.pem
# Optional:
# GITHUB_INSTALLATION_ID=<only sync this installation>
# SYNC_INTERVAL_MINUTES=10
# GITHUB_WEBHOOK_SECRET=<only if the App's webhook is active and reachable>
# GITHUB_API_URL=<only for GitHub Enterprise Server, e.g. https://ghe.example.com/api/v3>
```

Keep the `.pem` outside the repo (`~/` works in this path). For "Sign in with
GitHub", also set `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` (the App's Client ID
and a client secret) with the callback URL
`http://localhost:3000/api/auth/callback/github`. This turns the demo login off,
and a demo session that's still open counts as signed out. Restart `pnpm dev`
after editing `.env`.

```bash
pnpm sync
```

It prints one line per org, e.g. `synced my-org: 13 repos (0 unchanged), 15 services, CI runs updated in 4 repos`.
Run it again and every repo shows as unchanged (GitHub answered 304, no rate
limit spent). Then `pnpm dev`, sign in with GitHub as a member of that org,
and it appears next to the fixture org. If the org's name is already taken by
another catalog org (e.g. `acme`), it gets `<name>-<GitHub org id>`.

CI status: a service page's "CI" section lists the GitHub Actions workflows that
run for it with the latest default-branch run, and catalog rows show a
"CI passing/failing/running" badge. The fixture org has workflows but no runs, so
it shows "No runs synced". A new run is picked up by the next sync even when no
file changed.

To keep it current, run `pnpm worker` instead: it syncs every 10 minutes and
runs syncs queued by `POST /api/orgs/<org>/sync`. Stop it with Ctrl-C.

## Other commands

```bash
pnpm check
```

```bash
pnpm seed
```

`pnpm check` runs lint, typecheck, tests, and the CLAUDE.md/AGENTS.md identity
check. `pnpm test:db` runs the sync's Postgres integration tests (after `pnpm db:migrate`). `pnpm seed` is idempotent, so run it again after editing fixtures.

## Reset

```bash
docker compose down -v
```

That deletes the Docker database volume. With Homebrew Postgres, run
`dropdb catalog` instead. Then run `pnpm run setup` again.

## Troubleshooting

- **`pnpm: command not found`**: run `corepack enable`. If `corepack` isn't found
  either, your Node is 25 or later, which dropped it; install Node 22
  (`brew install node@22`, then `export PATH="$(brew --prefix node@22)/bin:$PATH"`).
- **Setup says "neither 'service' nor 'docker' is available"**: no Postgres is
  running. Install one (Prerequisites), and with Homebrew put `postgresql@16`'s
  `bin` on your `PATH` so setup can find `psql`.
- **No "Sign in as Demo User" button**: GitHub sign-in is configured in `.env`,
  which turns the dev login off. Use `AUTH_GITHUB_ID= AUTH_GITHUB_SECRET= pnpm dev`
  to see the demo org.
- **Port 5432 in use by another Postgres**: either use it (setup creates the
  `catalog` role there if `psql` works), or stop it before using Docker.
- **`MissingSecret` from Auth.js**: `.env` is missing `AUTH_SECRET`. Delete
  `.env` and re-run `pnpm run setup`.
- **Sign-in page says sign-in isn't configured**: neither GitHub sign-in nor
  `AUTH_DEV_MODE=1` is set in `.env`. Use `pnpm dev`: the dev login only works with
  `NODE_ENV` development/test.
- **`pnpm start` fails with "AUTH_DEV_MODE=1 is not allowed when NODE_ENV=production"**:
  that's intended; production refuses to boot with the dev login enabled.
- **Every page fails with `UntrustedHost` under `pnpm start`**: production needs
  `AUTH_URL` (the app's public URL) in `.env`. `pnpm dev` doesn't.
- **"Sign in with GitHub" signs in but shows "not a member of any org"**: the org
  isn't connected yet (see `docs/specs/01-github-oauth.md`), or it restricts OAuth
  apps and an owner needs to approve Catalog on GitHub.
- **`pnpm sync` says "Missing or invalid settings"**: add `GITHUB_APP_ID` and
  `GITHUB_APP_PRIVATE_KEY_PATH` to `.env` (see above).
- **Synced org doesn't show up after GitHub sign-in**: memberships are set at
  sign-in, so sign out and back in after the first sync.
- **Stuck after resetting the database**: your old session points at a user that
  no longer exists, so you're treated as signed out. Sign in again.
