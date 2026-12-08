# AI usage log

Record of how AI tools were used to build Catalog, for Karl's CS146S course
reflection. Write entries honestly: failures, wrong turns, and human fixes are
the most useful part. Append new entries at the bottom (skill: `log-ai-usage`).

Entry format:

```
### <YYYY-MM-DD> — <task or PR>
- Tool: <Claude Code cloud session / subagent / skill name / other>
- What it did: <one line>
- Outcome: worked first try | needed fixes | failed
- Human intervention: <none | what Karl had to do>
- Notable: <hallucination, surprising success, time saved, lesson>
```

## Entries

### 2026-11-03 — Agent tooling setup (`chore(setup): agent tooling for alpha`)
- Tool: Claude Code cloud session
- What it did: Created `.claude/` settings, hooks, skills, and subagents, plus context files, spec template, alpha spec, decision log, and PR template.
- Outcome: worked first try
- Human intervention: none during the session; Karl wrote the setup prompt and exact settings/hook contents up front.
- Notable: `pnpm check` doesn't exist yet, so the pre-commit hook and the CLAUDE.md/AGENTS.md identity check are inert until the alpha adds a root `package.json` with a `check` script.

### 2026-11-03 — Alpha task 1: scaffold monorepo
- Tool: Claude Code cloud session
- What it did: Created the pnpm workspace (apps/web, packages/shared|analyzers|db), strict TS, ESLint + Prettier, Vitest projects (node + jsdom), and `pnpm check`.
- Outcome: needed fixes
- Human intervention: none
- Notable: Probing showed `pnpm setup` is a pnpm built-in. Running it edited `/root/.bashrc`, and reverting that edit was blocked by the sandbox. Also fixed by hand: Prettier flagged hand-written docs, so it was scoped to code files, and Next 16's `next-env.d.ts` imports generated `.next/types`, so it's gitignored and typecheck runs `next typegen` first.

### 2026-11-03 — Alpha task 2: agent context files
- Tool: Claude Code cloud session
- What it did: Updated the Commands and Layout sections of CLAUDE.md/AGENTS.md for the real scripts; replaced the setup-session PROGRESS.md with the alpha format.
- Outcome: worked first try
- Human intervention: none
- Notable: The setup session's files were already on this branch, so no merge was needed.

### 2026-11-03 — Alpha task 3: sample fixture org
- Tool: Claude Code cloud session
- What it did: Generated `fixtures/orgs/acme` (13 fake repos: TS/JS/Python/Go, a 3-package pnpm monorepo, shared libs `@acme/ui-kit`, `@acme/api-client`, `@acme/node-common`, `go-platform`, `acme-pycommon`, one repo without CODEOWNERS) plus `fixtures/edge-cases` for malformed input.
- Outcome: needed fixes
- Human intervention: none
- Notable: The root `.gitignore` swallowed the fixture `dist/` folder, which exists to test that generated folders are skipped. Added a negation rule.

### 2026-11-03 — Alpha task 4: analyzer contract
- Tool: Claude Code cloud session
- What it did: Defined `Analyzer`/`RepoFiles`/`Fact` types in `@catalog/shared`, wrote `packages/analyzers/CONTRACT.md`, a fixture loader, and a contract test that throws on `fetch`/`Math.random`, shifts the fake clock between two runs, and deep-freezes the input.
- Outcome: worked first try
- Human intervention: none
- Notable: Renamed the setup skill's "diagnostics" to "warnings" to match the alpha plan's `AnalyzerResult`, so skill, template, and contract agree.

### 2026-11-03 — Reviewer subagent on tasks 1–4
- Tool: `reviewer` subagent
- What it did: Reviewed the scaffold/fixtures/contract diff; 1 must fix, 8 should fix, 4 nits.
- Outcome: needed fixes
- Human intervention: none
- Notable: Its best catch was that the contract test's traps could be swallowed by an analyzer's own try/catch, and that with an empty registry the test proved nothing. Added trap-call tracking and self-tests with deliberately bad analyzers. Its must fix (session link in PROGRESS.md) conflicted with Karl's explicit PROGRESS format, so it was overruled and logged as decision 5.

### 2026-11-03 — Alpha task 5: owners analyzer
- Tool: Claude Code cloud session
- What it did: CODEOWNERS (.github/, root, docs/) with line-numbered high-confidence facts via `codeowners-utils` `matchPattern`; package.json/pyproject author+maintainers as low-confidence fallback; shared manifest parsers.
- Outcome: needed fixes
- Human intervention: none
- Notable: The first test run failed on my own wrong expectation (CODEOWNERS line 4 vs 3, since the file starts with a comment). Wrote a line-aware CODEOWNERS parser because the library's `parse` drops line numbers.

### 2026-11-03 — Alpha task 6: stack and dependencies analyzer
- Tool: Claude Code cloud session
- What it did: Language (manifest ecosystem, TS-vs-JS and no-manifest cases decided by file-extension tally), framework from dependency names, `package` facts for published names, dependency facts (npm/PEP 621/poetry/go.mod), plus a pure `resolveInternalDependencies` with PEP 503 name normalization.
- Outcome: worked first try
- Human intervention: none
- Notable: Malformed manifests produce one warning each and the analyzer falls back to the extension tally; covered by the edge-case fixture.

### 2026-11-03 — Alpha task 7: docs analyzer
- Tool: Claude Code cloud session
- What it did: Markdown docs per service (README first), title from ATX/setext heading or filename, plain-text excerpt (front matter, code fences, inline markup stripped, 200-char word-boundary cut); skips node_modules/dist/generated/.github.
- Outcome: worked first try
- Human intervention: none
- Notable: The fixture `dist/README.md` (rescued from .gitignore in task 3) is what the skip test exercises.

### 2026-11-03 — Alpha task 8: service discovery
- Tool: Claude Code cloud session
- What it did: `discoverServices` (repo = service; pnpm-workspace.yaml / npm `workspaces` packages with their own manifest become services) and a pure `analyzeOrg` pipeline (discovery → every registered analyzer → internal edges, slug de-duplication). The contract test now also runs every analyzer at every discovered package root.
- Outcome: worked first try
- Human intervention: none
- Notable: The org test pins all 11 expected internal edges across npm, PyPI (with `acme_pycommon` → `acme-pycommon` normalization) and Go.

### 2026-11-03 — Alpha task 9: database schema and seed
- Tool: Claude Code cloud session
- What it did: Prisma schema (Org, Repo, Service, Fact, Owner, Dependency, Doc, User, Membership), init migration, a pure `toRows` mapper with tests, and `pnpm seed` (one transaction, deterministic ids, demo user + membership).
- Outcome: worked first try
- Human intervention: none
- Notable: Verified idempotency against real Postgres: row counts identical across three seeds (15 services, 20 owners, 59 dependencies of which 11 internal, 25 docs).

### 2026-11-03 — Alpha task 10: catalog API and page
- Tool: Claude Code cloud session
- What it did: zod DTOs in `@catalog/shared`, `@catalog/db` queries (ILIKE search over name/description/owners, owner + language filters, 20/page, facets), `GET /api/orgs/:orgId/services` with 401/400/404/403, the catalog page (server-rendered first page, debounced live search, `/` focuses search, URL kept in sync), and RTL + route tests.
- Outcome: needed fixes
- Human intervention: none
- Notable: 3 RTL tests failed at first because the `/` hint was inside the search `<label>`, so its accessible name no longer matched. Moved the name onto the input. Also upgraded ESLint 9 → 10 after pnpm flagged 9.x as end-of-life. Minimal Auth.js wiring landed now (routes need sessions to return 401); task 13 adds the sign-in page and guard.

### 2026-11-03 — Reviewer subagent on tasks 5–9, and fixes
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: The review found 1 must fix, 8 should fix, and 14 nits. Fixed: the must fix (no malformed file was ever seeded; added a truncated `package.json` to `data-pipelines` and a pattern-less CODEOWNERS line to `legacy-reports`), slug collisions, per-dependency internal marking, negated/`?`/`**` workspace globs, warnings for unparseable workspace packages and repo-level warnings kept on services, the side-effect-free `demo.ts`, docs excerpts (intro right after the heading, badge rows, snake_case), wider purity lint, runtime-first framework choice, go `// indirect`, extras scoping, code-point sorting, and exact self-test assertions.
- Outcome: needed fixes
- Human intervention: none
- Notable: Several real bugs the analyzer tests missed (slug collisions, a second dependency name on the same target stored as external). My batch Python edit scripts broke twice because Prettier had rewrapped lines, and once a stray `export -n` dumped the shell environment into the session transcript (nothing written to the repo). Skipped as low value for the alpha: escaped `\#` in CODEOWNERS, duplicate-publisher warnings, and the redundant `orgId` index.

### 2026-11-03 — Alpha task 11: service detail API and page
- Tool: Claude Code cloud session
- What it did: `GET /api/services/:id` (401/400/404/403/200), service page with a "Who to contact" callout (low-confidence owners flagged), "Depends on"/"Used by" links, external deps collapsed, docs with excerpts, a muted source file on every fact, and a 404 page. RTL + route tests, and a check of the real queries against seeded Postgres.
- Outcome: worked first try
- Human intervention: none
- Notable: Running the real query showed search for "api" also matches `recommendations` through its description ("…recommendations API"), as intended.

### 2026-11-03 — Alpha task 12: dependency graph
- Tool: Claude Code cloud session
- What it did: `GET /api/orgs/:orgId/graph` (internal edges only, `focus` + `depth` 1–5, 404 for unknown focus), a pure dagre layout helper with tests, and a React Flow page (language-colored nodes, focus panel, depth control, "show whole org", URL kept in sync).
- Outcome: worked first try
- Human intervention: none
- Notable: React Flow isn't tested in jsdom (it needs measured DOM sizes). Layout and focus logic are pure and unit-tested instead, and the real rendering gets checked in the Puppeteer screenshots (task 15).

### 2026-11-03 — Alpha task 13: dev login placeholder
- Tool: Claude Code cloud session
- What it did: `/signin` with a visible "Dev login — GitHub OAuth coming soon" note and a one-click demo sign-in, a production guard (`instrumentation.ts`) with unit tests, and a test that discovers every API route with `import.meta.glob` and asserts 401 without a session. Verified with curl against `pnpm dev`: 401s signed out, a real session via the credentials callback, then search/detail/graph/focus and all pages returning fixture data.
- Outcome: needed fixes
- Human intervention: none
- Notable: `next dev` silently generated `apps/web/AGENTS.md` with instructions aimed at AI agents. I treated it as dependency output, disabled it (`agentRules: false`), and logged it as decision 8.

### 2026-11-03 — Alpha task 14: CI workflow
- Tool: Claude Code cloud session
- What it did: `.github/workflows/ci.yml` on pull requests: Postgres 16 service container, corepack pnpm, `pnpm check`, migrate, seed twice, build. Read-only permissions, no stored secrets (AUTH_SECRET generated per run).
- Outcome: worked first try
- Human intervention: none
- Notable: Simulated it locally from a fresh clone with env vars only (no `.env`) against a new empty database: install → check → migrate → seed ×2 → build passed in ~31s. The real GitHub run hasn't been observed from this session.

### 2026-11-04 — Reviewer subagent on tasks 10–12, and fixes
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: The review found 1 must fix, 7 should fix, and 11 nits. Fixed: the dev login now requires `NODE_ENV` development/test (it was on for unset or staging), stable `name, id` ordering, the pager no longer gets stuck past the last page, the service page no longer 500s on a malformed id, external deps grouped by their source manifest, `dependents` scoped to the org, a pure `toGraph` with an internal-only edge test, a `GraphView` click/focus test (React Flow mocked), page-guard tests, StrictMode-safe first fetch, depth 1–5, and spec + decision 9 updated for search scope and route order.
- Outcome: needed fixes
- Human intervention: none
- Notable: The must fix was a real spec miss in my own task 13 code, which the reviewer caught while reviewing task 12. Not fixed: `trustHost: true` (fine for the alpha's local dev login, revisit with OAuth) and showing `repo` in catalog rows.

### 2026-11-04 — Alpha task 15: screenshots and local run guide
- Tool: Claude Code cloud session
- What it did: `scripts/screenshots.ts` (shot list defined once, signs in through the dev login, waits for fixture text and React Flow nodes/edges, fails on error or empty states), 5 PNGs in `docs/alpha/`, and `docs/alpha/RUN_LOCALLY.md` for Karl's Mac (Docker or Homebrew Postgres).
- Outcome: needed fixes
- Human intervention: none
- Notable: The first run failed because the sign-in redirect chain (`/` → `/orgs/acme`) finished after Puppeteer's navigation wait; it now waits for the org URL. Reading the PNGs showed the focused graph was over-zoomed, so `fitView` is capped at `maxZoom: 1.1`.

### 2026-11-04 — Final reviewer pass and definition-of-done checks
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: Reviewed the whole branch against main: 1 must fix (redirect loop between `/` and `/signin` for a signed-in user with no org, hit after a database reset), 2 should fix (Node engine too loose for `--env-file-if-exists`; corepack before setup-node in CI), and nits. All fixed: a stale session now counts as signed out, `/signin` shows errors with a sign-out button, Node >=22.12, CI enables corepack after setup-node, setup exits clearly if Postgres doesn't come up, and RUN_LOCALLY troubleshooting is corrected. Reproduced the loop scenario against `pnpm dev` before and after the fix.
- Outcome: needed fixes
- Human intervention: none
- Notable: The reviewer couldn't read `.env.example` (the `Read(./.env.*)` deny rule also matches it); I'd written that file myself and confirmed it holds only placeholders.

### 2026-11-04 — Alpha session wrap-up
- Tool: Claude Code cloud session (+ 4 `reviewer` subagent runs)
- What it did: Built all 15 alpha tasks. From a fresh clone with the DB and role dropped: `pnpm run setup`, seeding twice gives identical row counts, `pnpm check` (183 tests) and `pnpm build` pass, `pnpm start` with the dev login refuses to boot, curl checks pass, and 5 screenshots were taken and inspected.
- Outcome: needed fixes
- Human intervention: none
- Notable: Most useful habit: running the reviewer after every few tasks. It caught real bugs each time (contract test that couldn't fail, slug collisions, dev login enabled outside dev/test, the redirect loop). Least reliable habit: my own batched find-and-replace edit scripts, which broke four times on reformatted code. Surprises: `pnpm setup` being a built-in, and Next 16 writing its own AGENTS.md for agents.

### 2026-11-23 — Post-alpha tech-debt PR (KAN-41–45, pnpm start hang)
- Tool: Claude Code cloud session + `reviewer` subagent
- What it did: Catalog rows show the repo, CODEOWNERS handles `\#` and inline comments, duplicate package publishers warn, the redundant index is dropped, CI caches the pnpm store, and `pnpm start` exits instead of hanging when the production guard fires.
- Outcome: needed fixes
- Human intervention: none
- Notable: My first CODEOWNERS tests failed because they analyzed the repo root instead of the package folder; once fixed, I confirmed they fail against the old parser. The reviewer found no must-fixes, but caught that a PR-only CI workflow never saves a cache new PRs can use, so CI now also runs on main.

### 2026-11-23 — Headless features PR (warnings UI, health/config, Docker, smoke CI, specs 02–04)
- Tool: Claude Code cloud session + `reviewer` subagent
- What it did: Service pages list files the analyzers couldn't read; public `/api/health`; a startup config check; a production Docker image and `deploy/` Compose stack (migrate job, healthchecks, optional Caddy); CI jobs for a Puppeteer smoke test and the Docker stack; specs for the sync worker, self-hosting and e2e tests.
- Outcome: needed fixes
- Human intervention: none
- Notable: Started a Docker daemon in the sandbox and ran the whole stack: db healthy → migrate exits 0 → web healthy, demo seed loads 15 services. Hit three sandbox walls along the way: Debian mirrors blocked (built on the full Node image via a new `NODE_IMAGE` arg), Docker Hub rate-limiting a metadata check, and a healthcheck I'd hard-coded to port 3000, which running on another port exposed.

### 2026-11-23 — Reviewer subagent on the headless-features PR, and fixes
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: 1 must fix (the deploy guide suggested a base64 Postgres password, whose `/` breaks the database URL), 10 should fix, 10 nits. Fixed: hex password guidance, TCP `pg_isready`, CI now checks the real image (refuses a missing secret, non-root, no `.env`) and shows logs on failure, `WEB_BIND` so Caddy can't be bypassed, a tested `toWarnings` mapping, zod on `/api/health`, missing spec criteria, and no fixed sleep in the screenshot script.
- Outcome: needed fixes
- Human intervention: none
- Notable: The password bug would only show up for real users, because CI happened to use a hex password. A good example of a reviewer reading docs as carefully as code. Didn't split the PR as it suggested, because Karl asked for exactly two PRs here.

### 2026-11-23 — GitHub OAuth skeleton PR (spec 01)
- Tool: Claude Code cloud session + `reviewer` subagent
- What it did: GitHub sign-in alongside the dev login, user + membership sync by GitHub id, read-only scopes, no stored token, `AUTH_URL` in production; a `User` migration; spec 01 and decision 14. Built entirely against mocks, since there's no OAuth app yet.
- Outcome: worked first try
- Human intervention: none yet. A real login needs Karl's OAuth app and test org.
- Notable: Ran it with placeholder credentials to check the wiring end to end, up to the GitHub redirect: correct scopes and callback URL. Used a separate database for this branch because another branch's migration was already applied to the shared one. `prisma migrate dev` refused to run non-interactively, so the migration SQL came from `prisma migrate diff`.

### 2026-11-23 — Reviewer subagent on the OAuth skeleton, and fixes
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: 0 must fix, 7 should fix. The important one was a takeover path I'd designed in: matching orgs by login, which can be re-registered after a rename (and the fixture org `acme` already matched the real github.com/acme). Now orgs match by GitHub's numeric id, only `read:org` is requested, no email is stored, sessions last 12 hours, the screenshot script targets the dev button, and the sync logic has unit tests through a fake transaction.
- Outcome: needed fixes
- Human intervention: none
- Notable: Both security issues (org-login reuse, unverified emails) were design-level, not bugs, and no test of mine could have caught them. This is the clearest case yet for an independent review pass.


### 2026-11-25 — Merging the three post-alpha PRs
- Tool: Claude Code cloud session
- What it did: Merged #3 and #4 at Karl's request, merging `main` into each remaining branch first (conflicts only in `instrumentation.ts`, the decision and usage logs, and `PROGRESS.md`). Then added the follow-up both PRs had listed: the startup check now requires `AUTH_URL` in production.
- Outcome: worked first try
- Human intervention: Karl asked for the merges; agents don't merge on their own.
- Notable: Checked that the two new migrations from different branches apply in order to a fresh database with no schema drift, before relying on CI for it.

### 2026-12-04 — GitHub sync worker (spec 02)
- Tool: Claude Code cloud session
- What it did: Built `packages/github`, `apps/worker`, the sync and webhook routes, and the queue/snapshot tables, all against an in-process fake GitHub that checks JWT signatures and installation tokens. Added `fileNeed` next to the analyzers with a test that analyzing only the fetched files equals analyzing everything. Ran the real `pnpm sync` CLI against the fake served over HTTP, using the test org's real ids, to check the org mapping.
- Outcome: worked first try, then mutation-checked: removing blob reuse or the failed-repo fallback each made a test fail, so the green run wasn't vacuous.
- Human intervention: Karl created the test org and GitHub App and sent the (non-secret) installation and org ids. The private key never left his machine, which is why the real-org run is his step.
- Notable: The new container's git identity defaulted to "Claude"; caught on the first local commit and amended before anything was pushed. Also caught a mutation experiment I'd left in an untracked file (`git checkout` can't restore untracked files) before committing.

### 2026-12-04 — Reviewer subagent on the sync worker, and fixes
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: 1 must fix, 10 should fix. The must fix: two syncs of the same org could overlap (a second queued job, `pnpm sync` beside `pnpm worker`, or a stale-job requeue shorter than a rate-limit wait) and duplicate rows. Fixed with an org row lock in the write transaction, a queue that won't claim a second job for an installation with one running, and a 2-hour stale threshold. Also: snapshots record the file-rules version, the seed and a sync can no longer share the `acme` org, queue errors no longer kill the worker, one bad installation no longer stops `pnpm sync`, webhook input/output go through zod, uninstalls disconnect the org, and tests now cover repo removal and check every fetched blob against `fileNeed`.
- Outcome: needed fixes
- Human intervention: none
- Notable: The new concurrency test was mutation-checked: deleting the `FOR UPDATE` line makes it fail. Declined the suggestion to split into four PRs; tonight's deadline and one reviewable feature outweigh it, and the commits are already split by layer.

### 2026-12-04 — CI status from GitHub Actions (spec 05)

- Tool: Claude Code cloud session, plus a `test-writer` subagent
- What it did: Wrote spec 05 with an "Interfaces" section, so the `test-writer` subagent could write the analyzer, file-selection, client and shared-logic tests from the spec while the main session built the code. Then built the workflows analyzer, the runs endpoint in the GitHub client and the fake, the `CiRun` table, the sync step, the queries and the UI. The sync, Postgres, read-side and UI tests were written in the main session.
- Outcome: worked first try. The subagent's 78 tests passed against code it hadn't seen. Mutation-checked 11 changes (path-filter prefix rule, negations, push vs pull_request filters, the ETag skip after file changes, latest-run selection, 403 handling, failure conclusions, the https-only URL check, the repo join, the catalog badge, runs cleanup on repo removal); each made a test fail.
- Human intervention: Karl is adding the Actions: Read permission to the App; real runs are checked on his Mac.
- Notable: Briefly stashed working-tree changes to compare type errors against `main` while the subagent was editing test files, which could have clobbered its edits. Nothing was lost, but this was a real race. Parallel agents on one working tree need separate files or worktrees.

### 2026-12-04 — Reviewer subagent on CI status, and fixes
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: 1 must fix, 4 should fix, 5 nits. The must fix: GitHub's `branch=` filter matches a run's head branch, so a pull request *from* a branch named `main` (a fork's main, say) could show as the default branch's status, and `exclude_pull_requests` doesn't remove those runs. The fake GitHub shared the same wrong assumption, so the tests couldn't catch it. Now pull-request runs are ignored. Also fixed: an error right after a workflow-file change left the old runs ETag behind; the non-403 error path and a runs-only update on Postgres are now tested; exact-path filters no longer match a partial folder name; runs missing a status or time are dropped; yaml warnings can't print from an analyzer.
- Outcome: needed fixes
- Human intervention: none
- Notable: The must fix was a wrong belief about GitHub's API, written identically into the code, the fake and the tests, so the green suite proved nothing about it. Each fix was mutation-checked. Declined splitting into stacked PRs again: one feature, commits already split by layer.

### 2026-12-04 — Blast radius, Sync now, CI filter, worker in Compose (spec 06)
- Tool: Claude Code cloud session
- What it did: Wrote spec 06 and built four small gaps Karl picked from a list of "easy additions": a transitive blast radius on service pages (a proposal stretch goal), last-synced time and a "Sync now" button, a CI status filter, and the sync worker as an opt-in Compose service. Started a Docker daemon in the sandbox, built the tools image, and ran db + migrate + worker as uid 1000 with a mounted throwaway key; the worker claimed a queued job, so the "Sync now" path works end to end in Compose.
- Outcome: worked first try for the code; the Docker check needed workarounds (apt blocked behind the proxy, so the full `node:22-bookworm` base; Docker Hub rate limits, so the stack ran from the locally built image).
- Human intervention: Karl chose which gaps to build.
- Notable: A dev server started after `pnpm build` reloaded the sign-in page in a loop until `.next` was cleared; only the local check was affected.


### 2026-12-04 — Reviewer subagent on spec 06, and fixes
- Tool: `reviewer` subagent, then Claude Code cloud session
- What it did: 1 must fix, 4 should fix, 4 nits. The must fix: the Compose secret's default path `deploy/github-app.pem` is inside the build context, and `.dockerignore`'s bare `*.pem` only matches at the context root, so the App's private key would have been copied into the tools image (and nothing in `.gitignore` kept it out of git). Fixed with `**/*.pem` (and `.key`, `.crt`), `*.pem`/`*.key` in `.gitignore`, and a CI check that the image holds no key file. Also fixed: the worker check in CI now asserts zero restarts and a "worker started" log line instead of the absence of an error, and builds the image in its own line; a 202 with an unexpected body no longer says "Couldn't reach the server"; the README's `chmod` needed `sudo` after the `chown`.
- Outcome: needed fixes
- Human intervention: none
- Notable: Confirmed the must fix rather than trusting it: a scratch `FROM scratch` build showed `*.pem` lets `deploy/github-app.pem` in and `**/*.pem` doesn't, and the real tools image built with a key at the default path holds none. Mutation-checked 15 changes to the new logic. Two survived: a self-edge filter in the blast radius was dead code (`seen` already covers it) and was removed; truncating a CI-filtered page went unnoticed, so the Postgres test now checks page sizes and page 2. The first pass at the Postgres mutations "killed" them only because `DATABASE_URL` wasn't set and every test failed; a mutation run has to check *why* the suite failed.

### 2026-12-08 — Alpha leftovers: GitHub-only sign-in, run-guide fixes, README
- Tool: Claude Code cloud session
- What it did: Karl's first real run on his Mac surfaced alpha leftovers: the sign-in page still said "GitHub OAuth coming soon", the demo login sat next to GitHub's, `pnpm` was missing on Node 26 (no Corepack), and Homebrew's Postgres wasn't on `PATH` for setup. Asked Karl how far "GitHub login only" should go before building, because CI's smoke test and the screenshots depend on the dev login; he chose to hide it once GitHub is configured. The dev login now turns off then, demo sessions count as signed out, and the run guide covers both Mac problems. Also added a README (the repo had none) and decisions 18–19.
- Outcome: worked first try; checked in a real browser: sign in as the demo user, restart with GitHub configured, and the same browser lands on a GitHub-only sign-in page while the API answers 401 to the old cookie.
- Human intervention: Karl chose the scope (hide, not remove).
- Notable: Hiding the button alone would have left a hole: sessions are JWTs, so a demo session would have stayed valid for up to 12 hours after GitHub sign-in was configured. Caught while reading `auth.ts` before writing the change. The `reviewer` subagent found nothing must-fix; its should-fix was that nothing tested which providers `auth.ts` registers (now `auth.test.ts`), and it corrected my reasoning about which code loads `.env` (Node's `loadEnvFile` in `next.config.ts`, not `@next/env`; same conclusion, re-checked by running it). Seven mutations of the new checks each made a test fail.
