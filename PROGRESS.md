# Progress
Last updated: 2026-11-04T00:10:10Z · Session: https://claude.ai/code/session_01BBeQbJdir5iK3y8q3F1Buj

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
- Real: CI on pull requests (check, migrate, seed twice, build); Puppeteer screenshots (`pnpm screenshots`); `docs/alpha/RUN_LOCALLY.md`.
- Placeholder: all data is fixture data (`fixtures/orgs/acme`, fictional Acme Outfitters, `example.com` emails). No GitHub API, worker, or queue.
- Placeholder: login is a dev-only Auth.js credentials provider (`AUTH_DEV_MODE=1`, NODE_ENV development/test only) that signs in as `demo@example.com`. GitHub OAuth is not built.
- Not built (post-alpha): GitHub OAuth/App, live sync (`apps/worker`, `packages/github`), CI status facts, LLM summaries, Playwright e2e.

## Needs human
- Figma MCP (needs Figma connected in Karl's Claude account).
- Read-only Postgres MCP: the schema now exists; pick a maintained server and add it to `.mcp.json` with a read-only role.
- First CI run: `.github/workflows/ci.yml` was only simulated locally (fresh clone, env vars only). Confirm the first GitHub Actions run on the PR is green.

## Blockers
None.

## Next steps
- Post-alpha (not started): GitHub OAuth replacing the dev login (revisit `trustHost`), GitHub App + sync worker, CI status analyzer, Playwright e2e once its hosts are allowlisted.
- Small follow-ups from reviews (deliberately skipped for the alpha): show `repo` in catalog rows, escaped `\#` in CODEOWNERS, warn on duplicate package publishers, drop the redundant `Service.orgId` index.
