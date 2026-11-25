# Progress
Last updated: 2026-11-23T22:34:41Z · Session: https://claude.ai/code/session_01BBeQbJdir5iK3y8q3F1Buj

## Status
Current task: done. Alpha complete; all 15 tasks built and the §8 definition of done verified.
`pnpm check`: passing (183 tests, ~15s)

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
- Placeholder: all data is fixture data (`fixtures/orgs/acme`, fictional Acme Outfitters, `example.com` emails). No GitHub API, worker, or queue.
- Login: dev-only credentials provider (`AUTH_DEV_MODE=1`, development/test only), plus GitHub sign-in (spec 01) when `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET` are set. GitHub sign-in is built and tested against mocks; a real login needs the OAuth app (Break prep).
- Not built (post-alpha): GitHub App, live sync (`apps/worker`, `packages/github`), CI status facts, LLM summaries, the fuller e2e suite (spec 04).

## Needs human
- Figma MCP (needs Figma connected in Karl's Claude account).
- Read-only Postgres MCP: the schema now exists; pick a maintained server and add it to `.mcp.json` with a read-only role.
- Merge PR #2 (ksong151/Yggdrasil#2), which brings the alpha onto `main`; PR #1 only merged the setup commits. Its first CI run passed on 2026-11-04.

## Blockers
None.

## Next steps
- Post-alpha: GitHub sign-in built against mocks (spec 01; real login needs the OAuth app). Not started: GitHub App + sync worker, CI status analyzer, end-to-end smoke test with Puppeteer (decided instead of Playwright).
- Done after the alpha (tech-debt PR): repo shown in catalog rows, escaped `\#` and inline comments in CODEOWNERS, duplicate package publisher warnings, redundant `Service.orgId` index dropped, pnpm store cached in CI, `pnpm start` exits when the production guard fires.
