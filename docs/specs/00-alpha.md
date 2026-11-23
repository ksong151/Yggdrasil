# 00 — Alpha: catalog, service page, dependency graph

Status: accepted
Owner: Karl

## Problem

A team in a 5–20 team org can't quickly answer "who owns this service, what
does it depend on, and where are its docs?" The alpha proves Catalog can
answer that from repo files alone, end to end, before we touch the GitHub API.

## Scope

- Fixture org(s) under `fixtures/orgs/` with several repos, including a monorepo
  and at least one malformed file.
- Analyzers for owners (`CODEOWNERS`), dependencies (`package.json`), and docs
  (`README.md`, `docs/`), following the analyzer contract.
- `pnpm seed`: runs analyzers over fixtures and writes facts to Postgres.
- Dev-only login (no OAuth) that creates a session for a fixture user.
- Catalog page with search; service page; dependency graph page.
- API routes backing those pages.

## Out of scope

- Real GitHub sync, `apps/worker`, `packages/github`, webhooks.
- OAuth or production auth.
- CI status from live runs (fixture-derived only, if at all).
- LLM summaries.
- Playwright end-to-end tests.

## Requirements

1. Pages and API routes must read only from Postgres.
2. Every displayed owner, dependency, and doc link must show the source file it came from.
3. The dev login must be disabled unless `NODE_ENV` is `development` or `test`.
4. API routes must validate input and output with zod.
5. Malformed fixture files must not break the seed; they produce warnings.

## Acceptance criteria

- [ ] Searching the catalog for a substring (case-insensitive) returns every
      service whose name, description, or owner handle contains it, and no
      others (decision 9).
- [ ] A service page shows its owners, docs links, and dependencies, each
      with its source `{ repo, path }` visible.
- [ ] The dependency graph renders an edge for every internal dependency
      (service → service within the org) and none for external packages.
- [ ] Selecting a node in the graph focuses it (highlights it and its direct
      neighbors).
- [ ] Every API route returns 401 when called without a session.
- [ ] `pnpm seed` completes on the fixtures, including the malformed one.

## Test plan

| Criterion | Test file | Fixtures |
| --- | --- | --- |
| Search | `servicesWhere` unit test, catalog route + `CatalogView` tests; curl against seeded DB | `fixtures/orgs/*` |
| Service page sources | service page test (RTL + jsdom) | repo with CODEOWNERS + README + package.json |
| Internal edges only | `toGraph` + `resolveInternalDependencies` unit tests | repos depending on each other and on npm packages |
| Focus node | `GraphView.test.tsx` (RTL + jsdom, React Flow mocked) | small 4-node graph |
| 401 without session | one test per route | — |
| Seed with malformed file | analyzer tests + seed test | malformed `package.json` / `CODEOWNERS` |

## Open questions

- Graph library choice (decide in alpha, log in `docs/decisions.md`).
- How a "service" maps to a monorepo package (assume one service per
  workspace package with a `package.json` `name`).

## Addendum (post-alpha)

- [x] A service with a malformed file (e.g. `data-pipelines`' broken
      `package.json`) shows it under "Files Catalog couldn't read" with its source
      file (`ServiceDetailView.test.tsx`, `toWarnings` in `queries.test.ts`).
