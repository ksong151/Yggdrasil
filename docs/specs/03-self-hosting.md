# 03 — Self-hosting

Status: draft (preview pieces done)
Owner: Karl

## Problem

Catalog is for orgs with no platform team, so running it has to be one command
on a small server: no Kubernetes, no managed services, no hand-written config
beyond a few secrets. Upgrades must apply database changes by themselves.

## Scope

- Production Docker image (`Dockerfile`): `runtime` target for web, `tools`
  target for migrations and the demo seed. amd64 is tested in CI; arm64 (e.g.
  Apple silicon) builds from the same Dockerfile but isn't tested yet.
- `deploy/docker-compose.yml`: Postgres with a volume, a one-off `migrate`
  job, `web`, optional Caddy (`--profile https`), later the `worker`.
- `/api/health` and a startup configuration check.
- GitHub App setup through GitHub's App manifest flow.
- `docs/SELF_HOSTING.md`: setup, configuration reference, upgrades, backups,
  troubleshooting.
- Optional release workflow publishing images to GitHub's container registry.

## Out of scope

- Kubernetes/Helm, one-click cloud deploys.
- High availability (several web replicas, external Postgres failover).

## Requirements

1. `docker compose up -d --build --wait` from `deploy/` must bring up a healthy
   stack with only `deploy/.env` filled in.
2. Migrations must run before `web` starts, on every `up`.
3. `web` must refuse to start, naming the problem, if required configuration is
   missing or invalid, or if the dev login is enabled.
4. `web` must run as a non-root user and expose a healthcheck.
5. No secret may be baked into an image (`.dockerignore` excludes `.env*`).
6. Production sign-in must use the configured `AUTH_URL`, not the request's Host header.

## Acceptance criteria

- [x] From a clean machine, the Compose stack reports `db` healthy, `migrate`
      exited 0 and `web` healthy (CI job `docker`).
- [x] `GET /api/health` returns 200 when Postgres answers and 503 when it doesn't.
- [x] Missing `AUTH_SECRET` or `AUTH_DEV_MODE=1` makes the container exit 1 with a message
      (CI job `docker` checks the missing-secret case against the real image).
- [x] The web container runs as a non-root user and the image contains no `.env` file
      (CI job `docker`).
- [x] `docker compose run --rm migrate pnpm seed` loads the demo data.
- [ ] A user can sign in with GitHub on a fresh deployment (needs spec 01).
- [ ] A sign-in request with a forged `Host` header still redirects to `AUTH_URL` (spec 01).
- [ ] The worker service syncs a real org (needs spec 02).
- [ ] Creating the GitHub App through the manifest link yields a working install.
- [ ] Following `docs/SELF_HOSTING.md` on a fresh VM works start to finish.
- [ ] Upgrading to a newer image applies new migrations with no manual step.

## Test plan

| Criterion | Test | Notes |
| --- | --- | --- |
| Healthy stack | CI job `docker` | Slim base image on GitHub's runner |
| Health endpoint | `apps/web/app/api/health/route.test.ts` | |
| Config check | `apps/web/lib/config.test.ts`, `instrumentation.test.ts` | |
| Demo seed | CI job `docker` | |
| Sign-in, worker, manifest flow | manual on the test org | after specs 01/02 |
| Fresh VM | manual | cheap VM, follow the guide verbatim |
| Upgrade | manual: run an older image, then the new one | |

## Open questions

- Publish images (GitHub container registry) or build locally only? Default: build locally until v1.
- Read-only demo mode for evaluators (fixture data, no login)? It must not reuse the dev login.
- Confirm the `LICENSE` before inviting others to self-host.
