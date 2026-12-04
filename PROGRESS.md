# Progress
Last updated: 2026-12-04

## Status
Current task: CI status from GitHub Actions (spec 05), built and tested against a fake GitHub; in review.
`pnpm check`: passing (375 tests). `pnpm test:db`: passing (6 Postgres integration tests).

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
- Preview (not yet usable for real teams): production Docker image + `deploy/` Compose stack. Production has no sign-in until GitHub OAuth (spec 01).
- Real: GitHub sync (spec 02). `packages/github` (App JWT, installation tokens, rate-limit waits, ETags) and `apps/worker` (`pnpm sync` once, `pnpm worker` with a Postgres queue + 10-minute polling). Fetches only the files analyzers read, reuses unchanged repos via 304s, writes rows with the same code as the seed, isolates failing repos. `POST /api/orgs/:orgId/sync` and an HMAC-verified webhook route. Tested against an in-process fake GitHub over the 13 fixture repos, plus Postgres integration tests in CI.
- Real: CI status (spec 05). A pure workflows analyzer (`.github/workflows/*.yml`, monorepo mapping via `push` `paths` filters, malformed files → warnings) and, during sync, the latest default-branch run per workflow (one conditional request per repo, stored in `CiRun`). Service pages have a CI section and catalog rows a pass/fail badge. A missing Actions: Read permission is a warning, not a failure. The fixture org shows workflows with "No runs synced".
- Fixture data: the demo org is still `fixtures/orgs/acme` (fictional Acme Outfitters, `example.com` emails), loaded by `pnpm seed`.
- Login: dev-only credentials provider (`AUTH_DEV_MODE=1`, development/test only), plus GitHub sign-in (spec 01) when `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET` are set. GitHub sign-in is built and tested against mocks; a real login needs the OAuth app (Break prep).
- Not built: a "Sync now" button (the API exists), the worker in the Docker Compose stack, `workflow_run` webhooks (runs arrive with the next sync), LLM summaries, the fuller e2e suite (spec 04).

## Needs human
- Give the GitHub App **Actions: Read** and accept the new permission on the test org (needed for CI status).
- Real-org run on Karl's Mac (the App's private key stays there): add `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_PATH`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` to `.env`, then `pnpm sync`, `pnpm dev`, sign in with GitHub. The test org and App exist (installation and org ids received).
- Figma MCP (needs Figma connected in Karl's Claude account).
- Read-only Postgres MCP: pick a maintained server and add it to `.mcp.json` with a read-only role.

## Blockers
None.

## Next steps
- Merge the CI status PR once CI is green, then the real-org run above (check the CI section shows real runs).
- Refresh screenshots for the final writeup (warnings section, GitHub sign-in button, CI section, a GitHub-synced org).
- Demo script (3–5 minutes, ending with a live CODEOWNERS edit → `pnpm sync` → refresh).
- Final writeup (due 2026-12-10).
