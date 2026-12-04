# 06 — Blast radius, Sync now, CI filter, worker in Compose

Status: implemented (Compose worker checked in CI with a throwaway key; real org on Karl's machine)
Owner: Karl

## Problem

Four small gaps stand between the built features and how people would use them.
The service page lists only direct dependents, so "what breaks if this breaks?"
(a stretch goal in the proposal) still means clicking through the graph by hand.
The catalog never says how fresh its data is, and the sync API has no button. On
call, the first question is often "what's failing right now?", and the catalog
can't filter by CI status. And the production Compose stack can't sync GitHub at
all, because the worker isn't in it.

## Scope

- **Blast radius**: every service that depends on this one directly or
  transitively (internal dependency edges), with its distance in hops and the
  service it depends on along the way, on the service page and in `ServiceDetail`.
- **Sync status and "Sync now"**: the catalog page shows when the org was last
  synced from GitHub, or that it holds fixture data; GitHub-connected orgs get a
  "Sync now" button that calls `POST /api/orgs/:orgId/sync`.
- **CI filter**: `?ci=passing|failing|running|none` on the services API and a
  dropdown on the catalog page.
- **Worker in Compose**: an optional `worker` service (profile `github`) in
  `deploy/docker-compose.yml`, with the App's private key mounted as a Compose
  secret; `web` gets the GitHub sign-in and webhook variables.

## Out of scope

- Showing sync progress or job history in the UI (the button queues a job; the
  page says to refresh).
- External dependencies in the blast radius (only services in the catalog).
- Weighting the blast radius by criticality or traffic.
- Kubernetes/Helm manifests.

## Requirements

1. `ServiceDetail` must gain `blastRadius: { id, name, depth, via }[]`: every other
   service in the org with a path of internal dependency edges to this service,
   `depth` the length of the shortest such path, and `via` the service it reaches
   next on one shortest path (null when `depth` is 1). Sorted by depth, then name.
   Cycles must terminate; the service itself is never included.
2. The service page must show a "Blast radius" section with the count, each
   service linked with "direct" or "N hops via X", and a link to the dependency
   graph focused on this service with `depth` set to the deepest hop (capped at 5).
   With none, it must say no other service depends on it.
3. The catalog page must show "Last synced from GitHub <UTC time>" for an org with
   `syncedAt`, and "Fixture data, not synced from GitHub" for one without.
4. When the org has a GitHub installation, the catalog page must show a "Sync now"
   button that POSTs to the sync route and then shows "Sync queued" (or "A sync is
   already queued"), or the error the API returned. Orgs without an installation
   get no button.
5. `ServicesQuerySchema` must accept `ci` in `passing | failing | running | none`
   (anything else is a 400), and `listServices` must return only services whose
   CI badge equals it (`none`: badge is null), with `total` and paging computed
   after the filter.
6. The catalog must have a "Filter by CI status" dropdown that sets `ci`.
7. `deploy/docker-compose.yml` must define a `worker` service under profile
   `github`, built from the `tools` target, running the worker as a non-root user,
   with `GITHUB_APP_PRIVATE_KEY_PATH` pointing at a Compose secret file. Without
   the profile, `docker compose up` must work exactly as before, with no key file.
8. The worker must refuse to start, naming the missing setting, when `GITHUB_APP_ID`
   is unset; CI must check this against the built image.
9. `web` in Compose must pass through `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` and
   `GITHUB_WEBHOOK_SECRET` when set.

## Acceptance criteria

- [ ] Given edges web→checkout-api→node-common, `blastRadius("node-common")` is
      checkout-api (1, via null) then web (2, via checkout-api).
- [ ] Given a cycle a→b→a, `blastRadius("a")` is just b at depth 1.
- [ ] Given a service two shortest paths away, `via` is the one whose name sorts first.
- [ ] `getService` on the seeded fixtures: ui-kit's blast radius includes
      admin-console and cart-widget at depth 1 (Postgres test).
- [ ] The service page shows "Blast radius (2)", "direct" and "2 hops via checkout-api",
      and a graph link `/orgs/acme/graph?focus=acme.node-common&depth=2`.
- [ ] With an empty blast radius, the page says "No other service depends on this one".
- [ ] The catalog page header shows "Last synced from GitHub 2026-12-04 14:03 UTC" for
      that `syncedAt`, and the fixture text when it is null.
- [ ] Clicking "Sync now" POSTs `/api/orgs/acme/sync` and shows "Sync queued"; a 202
      with `alreadyQueued: true` shows "A sync is already queued"; a 409 shows the
      API's error message. No button when the org isn't connected.
- [ ] `GET /api/orgs/acme/services?ci=failing` passes `ci: "failing"` to `listServices`;
      `?ci=green` is a 400.
- [ ] `filterByCi` keeps only matching badges, with `none` meaning null.
- [ ] Choosing "Failing" in the CI dropdown fetches `/api/orgs/acme/services?ci=failing`.
- [ ] `listServices(org, { ci: "failing" })` returns only failing services and the
      right `total` (Postgres test).
- [ ] `docker compose config` without the profile has no `worker` and needs no key
      file; with `--profile github` the worker has the secret and `user: node`.
- [ ] In CI, the worker container exits non-zero with `GITHUB_APP_ID` in its output
      when `GITHUB_APP_ID` is unset.

## Test plan

| Criterion | Test file | Fixtures |
| --- | --- | --- |
| Blast radius (pure) | `packages/shared/src/graph.test.ts` | inline edges |
| Blast radius + CI filter on Postgres | `apps/worker/test/sync.db.test.ts` | acme fixtures |
| Service page section | `apps/web/components/ServiceDetailView.test.tsx` | `apps/web/test/service-fixture.ts` |
| Sync status + button | `apps/web/components/SyncStatus.test.tsx` | none |
| CI filter (API, pure, UI) | `apps/web/app/api/orgs/[orgId]/services/route.test.ts`, `packages/db/src/queries.test.ts`, `apps/web/components/CatalogView.test.tsx` | none |
| Compose | `.github/workflows/ci.yml` (docker job), checked locally with `docker compose config` | none |

## Open questions

- Assumed the blast radius counts dev dependencies too: a broken shared package
  breaks its dependents' builds and tests, even if not their production runtime.
- Assumed filtering by CI in memory is fine at this scale (orgs of 5–20 teams,
  a few hundred services at most); a SQL filter would need the badge stored.
