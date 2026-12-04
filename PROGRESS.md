# Progress
Last updated: 2026-12-04

## Status
Current task: GitHub App sync worker (spec 02), built and tested against a fake GitHub; in review.
`pnpm check`: passing (270 tests). `pnpm test:db`: passing (3 Postgres integration tests).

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
- Fixture data: the demo org is still `fixtures/orgs/acme` (fictional Acme Outfitters, `example.com` emails), loaded by `pnpm seed`.
- Login: dev-only credentials provider (`AUTH_DEV_MODE=1`, development/test only), plus GitHub sign-in (spec 01) when `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET` are set. GitHub sign-in is built and tested against mocks; a real login needs the OAuth app (Break prep).
- Not built: a "Sync now" button (the API exists), the worker in the Docker Compose stack, CI status facts, LLM summaries, the fuller e2e suite (spec 04).

## Needs human
- Real-org run on Karl's Mac (the App's private key stays there): add `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_PATH`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` to `.env`, then `pnpm sync`, `pnpm dev`, sign in with GitHub. The test org and App exist (installation and org ids received).
- Figma MCP (needs Figma connected in Karl's Claude account).
- Read-only Postgres MCP: pick a maintained server and add it to `.mcp.json` with a read-only role.

## Blockers
None.

## Next steps
- Merge the sync worker PR once CI is green, then the real-org run above.
- Refresh screenshots for the final writeup (warnings section, GitHub sign-in button, a GitHub-synced org).
- Final writeup (due 2026-12-10).
