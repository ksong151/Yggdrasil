# 02 — GitHub App + sync worker

Status: implemented (fake GitHub in CI; real-org run on Karl's machine)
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

- [x] Given a fake GitHub serving the 13 fixture repos, a full sync produces the
      same services, owners, dependencies and docs as `pnpm seed` (row-by-row).
- [x] Syncing twice with no changes leaves every row's content unchanged.
- [x] After a fake `push` that edits a repo's CODEOWNERS, re-sync of that repo
      changes only that repo's owners.
- [x] A webhook with a bad signature returns 401 and enqueues nothing.
- [x] With webhooks disabled, polling picks up a change within one poll interval.
- [x] A fake 403 with `x-ratelimit-remaining: 0` delays the next request until
      `x-ratelimit-reset` and the sync then completes.
- [x] A repo whose tree request fails ends with a stored warning; the other repos
      still sync.
- [x] `POST /api/orgs/:orgId/sync` returns 401 without a session, 404 for an unknown
      org, and 403 for non-members.
- [x] Every GitHub request the worker makes carries an installation token (the fake
      GitHub rejects anything else).
- [x] A sync fetches only analyzer-relevant paths; a 2 MB README is skipped with a
      warning citing it.
- [x] Re-syncing an unchanged repo sends conditional requests and the fake GitHub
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

## Resolved questions

- Queue: no library. A `SyncJob` table claimed with `FOR UPDATE SKIP LOCKED`
  (decision 15); pg-boss would add a dependency and its own schema for one job type.
- Poll interval: 10 minutes, `SYNC_INTERVAL_MINUTES`.
- Repos the App loses access to: their rows and stored snapshots are deleted on the
  next sync, so the org mirrors what the App can see.
- Uninstalling the App (webhook `installation.deleted`): the org is disconnected
  (`githubInstallationId` cleared, queued jobs failed, the sync endpoint answers 409)
  and its rows are kept as last synced. Without webhooks, an uninstall isn't noticed;
  the org simply stops changing.
- Concurrency: one sync per installation at a time (the queue won't claim a job whose
  installation has one running), and `saveSync` locks the org row, so even
  `pnpm sync` next to `pnpm worker` can't interleave writes.
- Changing `fileNeed`: bump `FILE_RULES_VERSION`; snapshots from older rules are
  refetched in full instead of reused on a 304.
- Org slugs: `acme` is reserved for the fixture org, and `pnpm seed` refuses to
  overwrite a GitHub-synced org.
- Permissions: Contents (read), Metadata (read), Organization members (read, for
  sign-in). Webhooks are optional; without a public URL the worker polls.

## What was built

| Piece | Where |
| --- | --- |
| App JWT, installation tokens, rate-limit waits, ETags, pagination | `packages/github/src/client.ts` |
| Fake GitHub (checks JWT signatures and installation tokens, serves trees/blobs, 304s, 500s, rate limits) | `packages/github/src/testing/fake-github.ts` |
| Which files analyzers need (`fileNeed`), proven equivalent on every fixture | `packages/analyzers/src/relevant.ts` |
| Fetch one repo (304 reuse, blob reuse by sha, 1 MB limit) | `apps/worker/src/fetch-repo.ts` |
| Sync an installation (shared `analyzeOrg` + `toRows` + `writeOrgRows` with the seed) | `apps/worker/src/sync.ts` |
| Queue + polling loop; `pnpm sync` / `pnpm worker` | `apps/worker/src/worker.ts`, `main.ts` |
| Snapshots, org mapping, unchanged-sync skip, Postgres queue | `packages/db/src/sync-store.ts` |
| `POST /api/orgs/:orgId/sync`, `POST /api/github/webhook` | `apps/web/app/api/...` |

Not built / known gaps: a "Sync now" button in the UI (the API exists); the worker
in the Docker Compose stack; pruning finished `SyncJob` rows; a database-level
guarantee of one queued job per installation (dedupe is a check-then-insert, and a
duplicate job is harmless because syncs are idempotent); empty repos are re-requested
each poll (GitHub sends no ETag for them).
