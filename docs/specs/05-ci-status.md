# 05 — CI status from GitHub Actions

Status: implemented (fake GitHub in CI; real-org run on Karl's machine)
Owner: Karl

## Problem

The proposal's MVP promises "CI status (from GitHub Actions)" for every service,
and it's the one MVP item not built. Someone on call wants to know whether a
service's main branch is green before they touch it, and today they have to
leave Catalog and dig through the Actions tab of the right repo. In a monorepo
they also have to work out which of several workflows covers their package.

## Scope

- A pure **workflows analyzer**: reads `.github/workflows/*.yml|*.yaml` and emits
  one `workflow` fact per workflow that covers the service (name, file, triggers,
  job ids), cited to the workflow file. Malformed files give a warning, never a throw.
- **Monorepo mapping** (in the analyzer, so it's pure and tested): a workflow
  whose `push` trigger has a `paths` filter covers only the services whose root
  that filter can match; a workflow with no such filter covers every service in
  the repo.
- **Live status during sync** (worker, not an analyzer): for each repo that has
  workflow files, one conditional request for recent runs on the default branch;
  keep the latest run per workflow file in a new `CiRun` table, written in the
  same `saveSync` transaction.
- A missing **Actions: Read** permission (GitHub answers 403) becomes a warning on
  that repo's services; the sync carries on.
- **UI/API**: a "CI" section on the service page and a pass/fail badge on catalog
  rows. `ServiceDetail` and `ServiceListItem` DTOs gain CI fields (zod).
- Fixture and seeded orgs show their workflows with "No runs synced".

## Out of scope

- Other CI systems (CircleCI, Buildkite, GitLab CI, Jenkins).
- Run history, durations, flaky-test stats, per-job status, logs.
- Pull-request runs (only the default branch).
- `workflow_run` webhooks: runs are picked up by the next sync (polling every
  `SYNC_INTERVAL_MINUTES`, or a push webhook).
- `paths-ignore`, `branches` filters and reusable-workflow (`workflow_call`) graphs.
- Workflows whose latest default-branch run is older than the 100 most recent
  runs in the repo (shown as "No runs synced").
- An LLM anywhere in this (CLAUDE.md: the LLM is never a source of CI status).

## Requirements

1. The workflows analyzer must read only files directly in `.github/workflows/`
   ending in `.yml` or `.yaml` (GitHub ignores subfolders), at the repo root, for
   every service in the repo (root or monorepo package).
2. Each valid workflow must produce `{ kind: "workflow", name, path, triggers, jobs }`
   cited as `{ repo, path }`, where `name` is the workflow's `name:` or, if absent,
   its path (as GitHub shows it); `triggers` are the event names under `on:`
   (string, list or map form) in file order; `jobs` are the job ids in file order.
3. A workflow file that isn't valid YAML, isn't a mapping, or lacks `on` or `jobs`
   must produce no fact and one warning citing that file.
4. Mapping rule: let *filters* be the `paths` of `on.push` (or of
   `on.pull_request` when there's no `push` trigger), ignoring `!negations`.
   A workflow covers a service when the service root is `""`, when there are no
   filters, or when some filter's literal prefix (the text before its first
   `*`, `?`, `[` or `+`) is a prefix of `<root>/` or starts with `<root>/`.
5. `fileNeed` must return `"content"` for workflow files, and `FILE_RULES_VERSION`
   must become 2 so repos synced under version 1 are refetched in full.
6. During sync, for every repo with at least one workflow file, the worker must
   call `GET /repos/{owner}/{repo}/actions/runs?branch=<default>&exclude_pull_requests=true&per_page=100`
   with the ETag from the previous sync (none when the repo's files changed, so runs
   are re-filtered against the current workflow files), and keep, per workflow file
   present in the repo, the run with the highest `run_number`, ignoring
   `pull_request`/`pull_request_target` runs (`branch=` matches a PR *from* a branch
   of that name).
7. A 304 must leave the stored runs untouched; a 200 must replace that repo's
   stored runs; a repo with no workflow files must have no stored runs and
   must make no runs request.
8. A 403 must add the warning "CI status unavailable: the GitHub App needs the
   Actions: Read permission" to that repo and keep its previously stored runs;
   any other runs error must add "couldn't fetch CI runs: <error>" and keep them too.
   Neither may fail the sync. If the repo's files changed in the same sync, the
   stored ETag must be cleared so the next sync re-filters the runs.
9. Runs must be stored in `CiRun` (org, repo, workflow path, workflow name, run id,
   run number, status, conclusion, event, head sha, html url, updated time),
   written inside `saveSync`'s transaction, and removed with their repo.
   A run URL that isn't `https://` must be stored as null.
10. A run's display state must be `passing` (completed + success), `failing`
    (completed + failure, timed_out or startup_failure), `running` (not completed),
    or `other` (completed with any other conclusion).
11. `ServiceDetail` must gain `ci: { name, path, triggers, jobs, source, run }[]`
    where `run` is `{ state, status, conclusion, url, runNumber, headSha, updatedAt }`
    or null; `ServiceListItem` must gain `ci: "passing" | "failing" | "running" | null`
    (failing if any covering workflow's latest run fails, else running if any is
    running, else passing if any passes, else null).
12. The service page must show a CI section listing each workflow with its state,
    a link to the run, the run number and short sha, its triggers and jobs, and its
    source file; with no runs it must say "No runs synced"; with no workflows it
    must say so. Catalog rows must show a CI badge when `ci` isn't null.
13. Workflow files must appear in the service page's sources list.

## Acceptance criteria

Analyzer (`packages/analyzers/src/workflows.test.ts`):

- [ ] Given `fixtures/orgs/acme/inventory-service/.github/workflows/ci.yaml`, the
      service gets one workflow fact with its name, `triggers: ["push", "pull_request"]`,
      its job ids, and `source: { repo: "inventory-service", path: ".github/workflows/ci.yaml" }`.
- [ ] Given `on: push` (string) and `on: [push, workflow_dispatch]` (list), triggers are
      `["push"]` and `["push", "workflow_dispatch"]`.
- [ ] Given a workflow without `name:`, the fact's name is its path.
- [ ] Given the storefront monorepo, `ci.yml` (paths `packages/web/**`,
      `packages/cart-widget/**`) covers web and cart-widget but not checkout-api;
      `checkout-api.yml` (paths `packages/checkout-api/**`) covers only checkout-api;
      `release.yml` (no filters) covers all three.
- [ ] Given filters `packages/*/src/**` or `**/*.ts`, every package is covered; given
      only `!packages/web/**`, every package is covered; given `docs/**`, none is.
- [ ] Given `fixtures/edge-cases/broken-workflows`: invalid YAML, a file with no
      `jobs`, and a YAML list each give one warning citing the file and no fact;
      `.github/workflows/nested/deep.yml` and `.github/workflows/notes.md` are ignored.
- [ ] A repo without `.github/workflows` gives no workflow facts and no warnings.
- [ ] The analyzer passes the contract test (pure, deterministic, cites files in
      `files`); workflow files are allowed outside a monorepo service's root.

File selection (`packages/analyzers/src/relevant.test.ts`):

- [ ] `fileNeed(".github/workflows/ci.yml")` and `(".github/workflows/x.yaml")` are
      `"content"`; `(".github/workflows/nested/x.yml")` and `("packages/a/.github/workflows/ci.yml")`
      are not `"content"`; `FILE_RULES_VERSION` is 2; analyzing only needed files still
      equals analyzing all files on every fixture.

GitHub client and fake (`packages/github/src/client.test.ts`):

- [ ] `listWorkflowRuns` sends `branch`, `exclude_pull_requests=true`, `per_page=100`,
      returns parsed runs with an ETag, and returns `{ notModified: true }` when the
      ETag matches.
- [ ] A non-`https://` `html_url` is returned as `url: null`; a `path` with `@ref` is
      cut at the `@`.
- [ ] With the fake's `forbidActions` set, the call throws `GitHubError` with status 403.

Sync (`apps/worker/test/sync.test.ts`, in-memory store):

- [ ] First sync stores the latest run (highest `run_number`) per workflow file for
      inventory-service and storefront, and no runs request is made for repos without
      workflow files.
- [ ] A second sync with no changes sends `If-None-Match` and the runs request
      answers 304; stored runs are unchanged.
- [ ] After a new run is added in the fake, the next sync stores it, even though the
      repo's files didn't change and no catalog rows are rewritten.
- [ ] With `forbidActions`, the sync completes, every service of a repo with workflows
      gets the "Actions: Read" warning, and previously stored runs are kept.
- [ ] Runs for a workflow file that no longer exists, or for `dynamic/...` paths, aren't stored.

Postgres (`apps/worker/test/sync.db.test.ts`):

- [ ] After a sync, `CiRun` holds the expected rows; removing the repo deletes them.

Shared logic (`packages/shared/src/ci.test.ts`):

- [ ] `runState` maps each status/conclusion in requirement 10; `ciBadge` follows the
      precedence in requirement 11 and returns null for no runs.

Read side (`packages/db/src/queries.test.ts`, `apps/web/components/*.test.tsx`):

- [ ] `toCi` joins workflows to runs by repo + path; a workflow without a run gets `run: null`.
- [ ] The service page shows "No runs synced" for a workflow without a run, a "Failing"
      state with a link to the run URL when it failed, and "No GitHub Actions workflows"
      when there are none.
- [ ] A catalog row with `ci: "failing"` shows a "CI failing" badge; with `ci: null`, none.
- [ ] `ServiceDetailSchema` and `ServiceListSchema` accept the new fields and reject an
      unknown `state`.

## Test plan

| Criterion | Test file | Fixtures |
| --- | --- | --- |
| Analyzer, mapping, malformed | `packages/analyzers/src/workflows.test.ts` | `fixtures/orgs/acme/{inventory-service,storefront}/.github/workflows/`, `fixtures/edge-cases/broken-workflows/` |
| Contract | `packages/analyzers/test/contract.test.ts` (existing, runs every analyzer) | all fixtures |
| File selection | `packages/analyzers/src/relevant.test.ts` | all fixtures |
| Runs client | `packages/github/src/client.test.ts` | fake GitHub runs endpoint |
| Sync, ETag, 403 | `apps/worker/test/sync.test.ts` | fake GitHub + acme fixtures |
| Postgres write | `apps/worker/test/sync.db.test.ts` | acme fixtures |
| State, badge | `packages/shared/src/ci.test.ts` | none |
| Read side | `packages/db/src/queries.test.ts` | none |
| UI | `apps/web/components/ServiceDetailView.test.tsx`, `CatalogView.test.tsx` | none |

## Interfaces

So tests can be written before the code:

- `packages/analyzers/src/workflows.ts`: `workflowsAnalyzer: Analyzer` (registered as
  `workflows`), `isWorkflowPath(path): boolean`, `coversRoot(filters: string[], root: string): boolean`.
- `@catalog/shared`: fact `{ kind: "workflow"; name: string; path: string; triggers: string[]; jobs: string[]; source }`;
  `type CiState = "passing" | "failing" | "running" | "other"`;
  `runState(status: string, conclusion: string | null): CiState`;
  `ciBadge(states: (CiState | null)[]): "passing" | "failing" | "running" | null`.
- `GitHubApp.listWorkflowRuns(installationId, repo, branch, etag?)` →
  `{ notModified: true } | { notModified: false; etag: string | null; runs: WorkflowRun[] }`, with
  `WorkflowRun = { id: string; name: string; path: string; runNumber: number; status: string; conclusion: string | null; event: string; headSha: string; url: string | null; updatedAt: string }`.
- `FakeGitHub`: `addRun(repo, run: Partial<FakeRun> & { path: string })`, `forbidActions: Set<string>`
  (repo names, or `"*"` for all) answering 403.
- `SyncStore.saveSync` input gains `ci: { repo: string; etag: string | null; runs: WorkflowRun[] }[]`
  (repos whose runs were refetched); `StoredSnapshot` gains `ciEtag: string | null`.

## Open questions

- Assumed one runs request per repo (100 most recent default-branch runs) is enough
  for orgs of this size; per-workflow requests would cost one call per workflow.
- Assumed a workflow with path filters only on `pull_request` still describes which
  packages it's for when it has no `push` trigger.
- Assumed a repo-root service (`root: ""`) is covered by every workflow in its repo.
