# 02 — GitHub App + sync worker

Status: draft
Owner: Karl

## Problem

The alpha only knows the fixture org: `pnpm seed` reads `fixtures/` from disk.
To be useful, Catalog has to read a real org's repos, keep its facts current as
people push, and do it without hitting GitHub's rate limits or needing a public
URL (many self-hosters run behind a firewall).

## Scope

- `packages/github`: GitHub App auth (app JWT → installation token), listing an
  installation's repos, and fetching the files analyzers need (tree + blobs).
- `apps/worker`: a long-running process that runs sync jobs from a queue in
  Postgres (no Redis).
- A sync job: fetch a repo's relevant files, run discovery + analyzers through
  the existing `analyzeOrg`, and write rows the same way the seed does (shared
  code, not a copy).
- Triggers: `POST /api/orgs/:orgId/sync` (org members), GitHub `push` webhooks
  (signature-verified), and periodic polling as a fallback.
- Installation → `Org` mapping, so installing the App on an org creates it.

## Out of scope

- CI status facts (separate analyzer/spec).
- LLM summaries.
- Repos from anywhere other than GitHub.

## Requirements

1. The worker must only call GitHub with installation tokens (never a personal token).
2. Only files analyzers use must be fetched: CODEOWNERS locations, manifests,
   workspace files, and Markdown; files over 1 MB must be skipped with a warning.
3. Sync must be idempotent: re-syncing an unchanged repo must not change any rows.
4. Polling must work with no inbound network access; webhooks only make it faster.
5. Webhook requests with a missing or wrong signature must be rejected (401) before any work.
6. The worker must back off when GitHub's rate-limit headers say so, and use
   conditional requests (ETags) so unchanged repos cost no rate limit.
7. A repo that fails to sync must not block other repos; its error must be stored
   and shown as a warning.

## Acceptance criteria

- [ ] Given a fake GitHub serving the 13 fixture repos, a full sync produces the
      same services, owners, dependencies and docs as `pnpm seed` (row-by-row).
- [ ] Syncing twice with no changes leaves every row's content unchanged.
- [ ] After a fake `push` that edits a repo's CODEOWNERS, re-sync of that repo
      changes only that repo's owners.
- [ ] A webhook with a bad signature returns 401 and enqueues nothing.
- [ ] With webhooks disabled, polling picks up a change within one poll interval.
- [ ] A fake 403 with `x-ratelimit-remaining: 0` delays the next request until
      `x-ratelimit-reset` and the sync then completes.
- [ ] A repo whose tree request fails ends with a stored warning; the other repos
      still sync.
- [ ] `POST /api/orgs/:orgId/sync` returns 401 without a session, 404 for an unknown
      org, and 403 for non-members.
- [ ] Every GitHub request the worker makes carries an installation token (the fake
      GitHub rejects anything else).
- [ ] A sync fetches only analyzer-relevant paths; a 2 MB README is skipped with a
      warning citing it.
- [ ] Re-syncing an unchanged repo sends conditional requests and the fake GitHub
      answers 304 for each (no rate limit spent).

## Test plan

| Criterion | Test file | Fixtures |
| --- | --- | --- |
| Full sync matches seed | `apps/worker/test/sync.test.ts` | fake GitHub over `fixtures/orgs/acme` |
| Idempotent re-sync | same | same |
| Push changes one repo | same | fixture repo with edited CODEOWNERS |
| Webhook signature | `apps/web/app/api/github/webhook/route.test.ts` | signed and unsigned payloads |
| Polling fallback | `apps/worker/test/poll.test.ts` | fake clock + fake GitHub |
| Rate limits | `packages/github/src/client.test.ts` | recorded 403/429 responses |
| Failed repo isolated | `apps/worker/test/sync.test.ts` | fake GitHub returning 500 for one repo |
| Sync route authZ | `apps/web/app/api/orgs/[orgId]/sync/route.test.ts` | — |
| Installation tokens, relevant paths, 304s | `packages/github/src/client.test.ts`, `apps/worker/test/sync.test.ts` | fake GitHub asserting headers and paths |

The webhook route is public by design (GitHub calls it): add it to `PUBLIC_ROUTES`
in `apps/web/test/api-401.test.ts`; its signature check replaces the session check.

Real-GitHub verification happens once the test org and App exist
(Jira epic "Break prep"); the fake GitHub covers everything else.

## Open questions

- Queue library: `pg-boss` or `graphile-worker` (both Postgres-only). Default: `pg-boss`.
- Default poll interval: 10 minutes? Make it configurable.
- How should repos be removed when the App loses access: delete, or keep and mark stale?
- Which GitHub App permissions exactly: Contents (read), Metadata (read); Actions
  (read) only once CI status is added.
