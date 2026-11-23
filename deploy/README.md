# Deploying Catalog (preview)

> **Not usable for real teams yet.** Production has no sign-in until GitHub
> OAuth lands (the dev login is refused in production by design), and there is
> no GitHub sync worker yet. This setup exists so the image, migrations and
> health checks are tested early. The full guide will be `docs/SELF_HOSTING.md`.

## What runs

| Service | Image target | Role |
| --- | --- | --- |
| `db` | `postgres:16` | Database, data in the `catalog-db` volume |
| `migrate` | `tools` | Applies migrations, then exits; `web` waits for it |
| `web` | `runtime` | The app on port `WEB_PORT` (default 3000), non-root, with a healthcheck on `/api/health` |
| `caddy` | `caddy:2` | Optional (`--profile https`): automatic HTTPS for `DOMAIN` |

## Run it

From this folder:

```bash
cp .env.example .env
```

Set `POSTGRES_PASSWORD` and `AUTH_SECRET` in `.env` (`openssl rand -base64 32`), then:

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

The web container refuses to start, with a message saying why, if
`DATABASE_URL` or `AUTH_SECRET` is missing or invalid, or if `AUTH_DEV_MODE=1`.

## Building behind a TLS-inspecting proxy

Pass the proxy's CA as a build secret, and pick a base image that already has
OpenSSL if your network blocks Debian's package mirrors:

```bash
docker build --secret id=extra_ca,src=ca.crt --build-arg NODE_IMAGE=node:22-bookworm --target runtime .
```
