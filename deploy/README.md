# Deploying Catalog (preview)

> **Preview.** Sign-in is GitHub only in production (the dev login is refused by
> design), and the GitHub sync worker is an optional service (profile `github`).
> Tested in CI with throwaway secrets, not yet run for a real team.

## What runs

| Service | Image target | Role |
| --- | --- | --- |
| `db` | `postgres:16` | Database, data in the `catalog-db` volume |
| `migrate` | `tools` | Applies migrations, then exits; `web` waits for it |
| `web` | `runtime` | The app on port `WEB_PORT` (default 3000), non-root, with a healthcheck on `/api/health` |
| `worker` | `tools` | Optional (`--profile github`): syncs GitHub orgs (queued "Sync now" jobs, webhooks, polling every `SYNC_INTERVAL_MINUTES`), non-root |
| `caddy` | `caddy:2` | Optional (`--profile https`): automatic HTTPS for `DOMAIN` |

## Run it

From this folder:

```bash
cp .env.example .env
```

In `.env`, set `POSTGRES_PASSWORD` to `openssl rand -hex 32` (it must be URL-safe: base64
can contain `/`, which breaks the database URL) and `AUTH_SECRET` to
`openssl rand -base64 32`. Then:

```bash
docker compose up -d --build --wait
```

Check it:

```bash
curl http://localhost:3000/api/health
```

Load the demo fixture data (optional):

```bash
docker compose run --rm migrate pnpm seed
```

Stop and delete everything, including the database volume:

```bash
docker compose down -v
```

Notes:

- `POSTGRES_PASSWORD` only takes effect when the `catalog-db` volume is first
  created. Changing it later doesn't change the existing database's password.
- With `--profile https`, set `WEB_BIND=127.0.0.1` so port 3000 isn't reachable
  from outside, bypassing Caddy.

The web container refuses to start, with a message saying why, if
`DATABASE_URL` or `AUTH_SECRET` is missing or invalid, or if `AUTH_DEV_MODE=1`.

## Sign in with GitHub and sync an org

Create a GitHub App (see `docs/alpha/RUN_LOCALLY.md`, "Sync a real GitHub org"),
then add to `deploy/.env`:

```
AUTH_GITHUB_ID=<the App's Client ID>
AUTH_GITHUB_SECRET=<a client secret>
GITHUB_APP_ID=<the App ID>
GITHUB_APP_PRIVATE_KEY_FILE=/path/outside/repo/github-app.pem
# Optional:
# GITHUB_INSTALLATION_ID=<only sync this installation>
# SYNC_INTERVAL_MINUTES=10
# GITHUB_WEBHOOK_SECRET=<only if the App's webhook can reach AUTH_URL>
```

The callback URL is `<AUTH_URL>/api/auth/callback/github`. The key file is
mounted into the worker as a Compose secret (never an environment value or part
of the image). The worker runs as uid 1000, so the file must be readable by it,
e.g. `sudo chown 1000:1000 github-app.pem && sudo chmod 400 github-app.pem`.
Keep it out of git; `*.pem` is in `.gitignore` and `.dockerignore`. Then:

```bash
docker compose --profile github up -d --build --wait
```

Without `--profile github` the worker doesn't run and no key file is needed.
The catalog page's "Sync now" button queues a sync for the worker to pick up.
The worker refuses to start, naming the setting, if `GITHUB_APP_ID` is missing
or the key file can't be read.

## Building behind a TLS-inspecting proxy

Pass the proxy's CA as a build secret, and pick a base image that already has
OpenSSL if your network blocks Debian's package mirrors:

```bash
docker build --secret id=extra_ca,src=/path/outside/repo/ca.crt --build-arg NODE_IMAGE=node:22-bookworm --target runtime .
```
