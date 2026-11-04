# Progress
Last updated: 2026-11-03T23:27:51Z · Session: https://claude.ai/code/session_01BBeQbJdir5iK3y8q3F1Buj

## Status
Current task: definition-of-done checks (§8)
`pnpm check`: passing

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
- Real: pnpm workspace, strict TS, ESLint + Prettier, Vitest, `pnpm check`.
- Real: analyzers (owners, stack/dependencies, docs), service discovery, internal-dependency resolution; all pure and contract-tested.
- Fixture data: `fixtures/orgs/acme` is a fictional org (Acme Outfitters); all names and emails are fake (`example.com`).
- Real: Postgres schema + idempotent `pnpm seed` from fixtures (no live GitHub).
- Real: catalog search/filters, service page, dependency graph, all reading only from Postgres; REST API with 401/403/404 and zod.
- Placeholder: login is a dev-only credentials provider (`AUTH_DEV_MODE=1`, demo user); GitHub OAuth is not built.
- Real: CI on pull requests (check, migrate, seed twice, build).
- Real: Puppeteer screenshots (`pnpm screenshots`) and `docs/alpha/RUN_LOCALLY.md`.

## Needs human
- Figma MCP (needs Figma connected in Karl's Claude account).
- Read-only Postgres MCP (choose a server once the schema exists).

## Blockers
None.

## Next steps
- Fresh-state run of RUN_LOCALLY.md, full reviewer pass, PR description.
