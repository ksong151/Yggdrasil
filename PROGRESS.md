# Progress
Last updated: 2026-12-08

## Status
Current task: alpha leftovers: GitHub sign-in only once configured (decision 18), run-guide fixes from Karl's Mac setup; in review.
`pnpm check`: passing (410 tests). `pnpm test:db`: passing (7 Postgres integration tests).

## Alpha tasks
- [x] 1. Scaffold monorepo
- [x] 2. Agent context files
- [x] 3. Sample fixture org
- [x] 4. Analyzer contract
- [x] 5. Owners analyzer
- [x] 6. Stack and dependencies analyzer
- [x] 7. Docs analyzer
- [x] 8. Service discovery
- [x] 9. Database schema and seed
- [x] 10. Catalog API and page
- [x] 11. Service detail API and page
- [x] 12. Dependency graph
- [x] 13. Dev login placeholder
- [x] 14. CI workflow
- [x] 15. Screenshots with Puppeteer, plus a local run guide

## What's real vs placeholder
- Real: analyzers (owners from CODEOWNERS with line numbers + low-confidence manifest fallback; language/framework/dependencies from package.json, pyproject.toml, go.mod; Markdown docs), service discovery (monorepo packages become services), internal-dependency resolution across npm/PyPI/Go. All pure and contract-tested.
- Real: Postgres schema + idempotent `pnpm seed`; catalog search/filters/pagination, service page, dependency graph with focus/depth, all reading only from Postgres; REST API with zod and 401/400/404/403.
- Real: CI on pull requests (check, migrate, seed twice, build, a Puppeteer smoke test, and the production Docker stack); Puppeteer screenshots (`pnpm screenshots`); `docs/alpha/RUN_LOCALLY.md`.
- Real: service pages list files the analyzers couldn't read; public `/api/health`; startup configuration check.
- Preview (not yet run for a real team): production Docker image + `deploy/` Compose stack, with GitHub sign-in and an optional sync worker (`--profile github`, App key as a Compose secret, non-root). CI builds the stack and checks the worker starts, reads its key and refuses a missing `GITHUB_APP_ID`.
- Real: GitHub sync (spec 02). `packages/github` (App JWT, installation tokens, rate-limit waits, ETags) and `apps/worker` (`pnpm sync` once, `pnpm worker` with a Postgres queue + 10-minute polling). Fetches only the files analyzers read, reuses unchanged repos via 304s, writes rows with the same code as the seed, isolates failing repos. `POST /api/orgs/:orgId/sync` and an HMAC-verified webhook route. Tested against an in-process fake GitHub over the 13 fixture repos, plus Postgres integration tests in CI.
- Real: CI status (spec 05). A pure workflows analyzer (`.github/workflows/*.yml`, monorepo mapping via `push` `paths` filters, malformed files → warnings) and, during sync, the latest default-branch run per workflow (one conditional request per repo, stored in `CiRun`). Service pages have a CI section and catalog rows a pass/fail badge. A missing Actions: Read permission is a warning, not a failure. The fixture org shows workflows with "No runs synced".
- Real: blast radius (spec 06): every service that depends on this one directly or transitively, with hops and the service in between, plus a link to the focused graph. Catalog shows when the org was last synced, a "Sync now" button for GitHub-connected orgs, and a CI status filter.
- Fixture data: the demo org is still `fixtures/orgs/acme` (fictional Acme Outfitters, `example.com` emails), loaded by `pnpm seed`.
- Login: GitHub sign-in (spec 01) when `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET` are set, and then only GitHub: the dev login and any demo session are off (decision 18). Without GitHub sign-in, a dev-only demo login (`AUTH_DEV_MODE=1`, development/test only) for the fixture org, used by CI's smoke test and `pnpm screenshots`. Built and tested against mocks; Karl's real login is in progress.
- Not built: `workflow_run` webhooks (runs arrive with the next sync), LLM summaries, the fuller e2e suite (spec 04), manifests other than npm/Python/Go (Rust, Java, Ruby repos get no language or dependencies; decision 19).

## Needs human
- If the real-org run shows "CI status unavailable": accept the App's Actions: Read permission on the test org (Settings → GitHub Apps → Configure). Karl added it to the App; acceptance on the org not yet confirmed.
- Real-org run on Karl's Mac (in progress; the App's private key stays there): add `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_PATH`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` to `.env`, then `pnpm sync`, `pnpm dev`, sign in with GitHub. The test org and App exist (installation and org ids received).
- Figma MCP (needs Figma connected in Karl's Claude account).
- Read-only Postgres MCP: pick a maintained server and add it to `.mcp.json` with a read-only role.

## Blockers
None.

## Next steps
- Finish the real-org run above (check the CI section shows real runs and "Sync now" with `pnpm worker` running); optionally a larger forked org (e.g. Sigstore) as a scale test.
- Refresh screenshots for the final writeup (warnings section, GitHub sign-in button, CI section, blast radius, a GitHub-synced org).
- Demo script (3–5 minutes, ending with a live CODEOWNERS edit → `pnpm sync` → refresh).
- Final writeup (due 2026-12-10).
