# Decisions

Newest last. Each entry: context, decision, alternatives considered.

## 1. Alpha runs on fixture data with a dev-only login

- **Date**: 2026-11-03
- **Context**: The alpha has to prove the core loop (repo files → facts →
  Postgres → pages) quickly. Real GitHub sync needs a GitHub App, credentials,
  and rate-limit handling, and OAuth needs registered apps and secrets, none
  of which an unattended agent session can or should set up.
- **Decision**: The alpha reads fake org repos from `fixtures/orgs/` via
  `pnpm seed`, and uses a dev-only login (enabled only in development/test)
  that signs in as a fixture user. The pages and API are built exactly as they
  will be with real data: they read only from Postgres.
- **Alternatives**:
  - Sync a real GitHub org from day one: blocked on credentials, slower, and
    makes tests depend on the network.
  - GitHub OAuth from day one: needs secrets and a registered app; adds no
    signal about whether the catalog itself is useful.
  - No auth at all in alpha: would skip the 401/403 paths that every route
    must get right later.

## 2. `pnpm run setup` instead of `pnpm setup`

- **Date**: 2026-11-03
- **Context**: The alpha plan names the setup command `pnpm setup`, but
  `pnpm setup` is a pnpm built-in (it configures `PNPM_HOME` in your shell
  rc file) and always takes precedence over a package script of that name.
- **Decision**: The script is called `setup` and is run as `pnpm run setup`.
  Docs and `CLAUDE.md` say `pnpm run setup` everywhere.
- **Alternatives**: rename to `pnpm bootstrap` (less discoverable, still
  differs from the plan); keep `pnpm setup` in docs (silently runs the wrong
  thing and edits the user's shell rc).

## 3. Pinned toolchain versions (stable over newest)

- **Date**: 2026-11-03
- **Context**: Several "latest" tags are new majors or pre-releases (TypeScript 7
  native port, Vitest 5, Prisma `latest` = 8.0 RC). Plugin support
  for them is uneven and the alpha needs boring, known-good tools.
- **Decision**: Pin exact versions: TypeScript 5.9.3, ESLint 10.13 (9.x is end-of-life) +
  typescript-eslint 8.72, Vitest 3.2.7, Prisma 6.19.3, Next.js 16.4.5,
  React 19.3, Tailwind 4.3, zod 4.6, Auth.js as `next-auth@5.0.0-beta.32`
  (v5 is the Auth.js line and supports the App Router; v4 is the legacy API).
- **Alternatives**: track `latest` (risk of breakage mid-alpha); next-auth v4
  (stable tag, but older API and no `auth()` helper).

## 4. One `.env` at the repo root; Prettier on code only

- **Date**: 2026-11-03
- **Context**: Next.js, Prisma, and scripts each look for `.env` in different
  places in a monorepo.
- **Decision**: A single root `.env` (gitignored, created by `pnpm run setup`
  from `.env.example` with a random `AUTH_SECRET`). `next.config.ts` loads it
  with `process.loadEnvFile`; db scripts use `node --env-file-if-exists`. Real
  environment variables win, so CI needs no file. Prettier checks code and
  config files only, so docs keep their hand-written formatting.
- **Alternatives**: per-package `.env` files (duplicated values); `dotenv-cli`
  (extra dependency for something Node 22 does natively).

## 5. Session link stays in PROGRESS.md

- **Date**: 2026-11-03
- **Context**: The reviewer subagent flagged the `Session: https://claude.ai/code/...`
  line in `PROGRESS.md` against the "no session links" rule. That rule
  (`CLAUDE.md` → Rules for agents) covers commit messages and PR descriptions;
  the alpha plan's `PROGRESS.md` format explicitly asks for the session link so a
  resuming session (or Karl) can find the transcript.
- **Decision**: Keep it in `PROGRESS.md` only. Never in commits or PR text.
- **Alternatives**: drop it (loses the resume pointer Karl asked for).

## 6. Prisma 6 without allowlisting build scripts; seed replaces derived rows

- **Date**: 2026-11-03
- **Context**: pnpm blocks dependency install scripts by default, including
  `@prisma/engines`' engine download. The seed must be idempotent.
- **Decision**: No build scripts are allowlisted. `@catalog/db`'s own
  `postinstall` runs `prisma generate` (workspace scripts aren't blocked), and
  the Prisma CLI downloads the engines it needs on first use from
  `binaries.prisma.sh`, which this network allows. The seed runs in one
  transaction: upsert org, repos and services by deterministic ids
  (`acme`, `acme/<repo>`, `acme.<slug>`), delete stale ones, and rebuild facts,
  owners, dependencies and docs from scratch. Raw facts and warnings are kept
  in `Fact.data`. Owners/dependencies/docs are denormalized tables for queries.
- **Alternatives**: `onlyBuiltDependencies: [prisma, @prisma/engines]` (not
  needed, so not added); per-row upserts for child rows (no natural keys,
  more code, same result).

## 7. Graph interaction: click focuses, second click opens

- **Date**: 2026-11-03
- **Context**: The plan says "click a node to focus it and open its service
  page". Navigating on the first click would make focusing impossible to see.
- **Decision**: The first click focuses the node (refetches `?focus=&depth=`,
  highlights it, shows a panel with owners and an "Open service page" link).
  Clicking the focused node again opens its service page. Layout is dagre,
  left to right (dependents on the left), and recomputed for each focus.
- **Alternatives**: open on click and focus on hover (no way to explore
  without leaving the page); double-click to open (less discoverable).

## 8. Dev login and Next.js's generated agent rules

- **Date**: 2026-11-03
- **Context**: The alpha needs a login without OAuth secrets. Separately, `next dev`
  (16.x) writes an `apps/web/AGENTS.md` telling agents to read Next's bundled docs.
- **Decision**: Auth.js credentials provider `dev`, registered only when
  `AUTH_DEV_MODE=1`. It takes no input and can only sign in as the seeded
  `demo@example.com`. `lib/dev-mode.ts` throws if `AUTH_DEV_MODE=1` with
  `NODE_ENV=production`, and `instrumentation.ts` calls it at server start, so
  `next start` refuses to boot that way. `pnpm build` sets `AUTH_DEV_MODE=0`
  (real env beats `.env`), so production builds never include the dev provider.
  JWT sessions, no DB adapter. Next's generated agent file is disabled with
  `agentRules: false`: agent context lives in the root `CLAUDE.md`/`AGENTS.md`,
  and text written by a dependency isn't treated as instructions.
- **Alternatives**: a hard-coded fake session in middleware (would skip the
  real 401 paths); committing Next's AGENTS.md (two sources of agent rules).

## 9. Search scope and API check order

- **Date**: 2026-11-04
- **Context**: The reviewer pointed out that search matching descriptions and
  owners diverged from the spec's "substring of a service name", and that the
  route check order was only written down in a skill.
- **Decision**: `q` matches name, description, and owner handles (ILIKE), because
  "who owns payments?" and "the recommendations API" are real searches; spec 00
  is updated. Every API route checks, in order: session (401), input (400), the
  org or record exists (404), membership (403). Signed-out callers learn
  nothing. A signed-in non-member can tell an existing id (403) from a missing
  one (404) on `/api/services/:id`; pages return 404 for both. Ids are
  `<org>.<slug>` and not secret, so the alpha accepts that.
- **Alternatives**: name-only search (misses owner lookups); 404 for non-members
  everywhere (hides existence but makes the 403 path untestable).

## 10. Screenshots with Puppeteer (not Playwright)

- **Date**: 2026-11-04
- **Context**: Playwright's browser download hosts are blocked in the cloud
  environment; Puppeteer's Chrome for Testing comes from `storage.googleapis.com`.
- **Decision**: `puppeteer` is a root dev dependency used only by
  `scripts/screenshots.ts`. pnpm doesn't run its install script; Chrome is fetched
  explicitly with `pnpm exec puppeteer browsers install chrome` (Chrome 155 here).
  No extra apt packages were needed in this VM. This VM presets
  `PUPPETEER_EXECUTABLE_PATH` to a system Chrome, so the screenshots in
  `docs/alpha/` were taken with that variable unset to use the downloaded
  Chrome for Testing. `devIndicators: false` keeps Next's dev badge out of shots.
- **Alternatives**: Playwright (post-alpha, needs allowlist changes); system Chrome.

## 11. Post-alpha tech-debt choices

- **Date**: 2026-11-23
- **CODEOWNERS escaping**: a comment starts with `#` at the line start or after
  whitespace (GitHub's rule); `\#` keeps its backslash because the matcher
  (`codeowners-utils` → `ignore`) already treats `\#` as a literal `#`.
- **Duplicate publishers**: dependencies resolve to the first publisher by
  service id; only the shadowed services get a warning (citing their own
  manifest), so the winner's page stays clean.
- **CI cache**: `actions/cache` on the pnpm store keyed by `pnpm-lock.yaml`,
  because `setup-node`'s `cache: pnpm` needs pnpm before corepack can install
  it. CI also runs on pushes to `main` so `main` saves a cache new PRs can restore.

## 12. Production image and Compose stack

- **Date**: 2026-11-23
- **Context**: Self-hosting (spec 03) needs a one-command deploy that applies
  migrations on upgrade, for orgs without a platform team.
- **Decision**: One multi-stage `Dockerfile`: a slim `runtime` target running the
  Next.js standalone server as the non-root `node` user with a healthcheck, and a
  `tools` target with the full workspace for `pnpm db:migrate` and the demo seed.
  `deploy/docker-compose.yml` runs migrations as a one-off `migrate` service that
  `web` waits for (`service_completed_successfully`), so every `up` migrates
  before serving, without putting the Prisma CLI in the runtime image. Caddy is
  an opt-in `https` profile. Standalone output is enabled only when
  `NEXT_OUTPUT=standalone`, so local builds are unchanged. `/api/health` is the
  only public route besides Auth.js's own, and the 401 test lists public routes
  explicitly. The `tools` target runs as root: it's a one-off job (migrate, seed)
  with no listening port. Base images use moving tags (`node:22-bookworm-slim`,
  `postgres:16`) for security updates; pin digests if reproducible builds matter.
  The web port binds to `WEB_BIND` (default all interfaces, so HTTP-only installs
  work); with the Caddy profile, set it to 127.0.0.1.
- **Alternatives**: migrate inside the web entrypoint (needs the Prisma CLI in
  the slim image, and races with several replicas); full `node:22-bookworm` base
  (no apt step, but ~1.8 GB instead of a slim image; kept as `NODE_IMAGE` option).
- **Note**: this sandbox's network blocks Debian mirrors, so the image was
  verified here with `NODE_IMAGE=node:22-bookworm`; the default slim image is
  verified by the `docker` CI job.

## 13. Puppeteer for end-to-end tests, not Playwright

- **Date**: 2026-11-23
- **Context**: Playwright needs two download hosts added to the cloud network
  allowlist; Puppeteer is already installed and `pnpm screenshots` already signs
  in and waits for real content.
- **Decision**: End-to-end checks use Puppeteer (with Vitest for structure, spec 04).
  The CI job `smoke` runs the screenshot flow as a smoke test and uploads the PNGs.
- **Alternatives**: Playwright (auto-waiting, trace viewer, multi-browser; not
  needed for a few Chrome-only flows).

## 14. GitHub sign-in: identity, orgs and tokens

- **Date**: 2026-11-23
- **Context**: Real users need GitHub sign-in (spec 01) before production is usable.
- **Decision**: Auth.js's GitHub provider with only the `read:org` scope. Users are
  matched by GitHub user id, orgs by GitHub's numeric org id (`Org.githubOrgId`),
  never by email or login: emails can be unverified and org logins can be
  re-registered after a rename, and either would let someone into another
  org's catalog. No email is stored. On each sign-in, memberships are set to the
  user's connected GitHub orgs; if GitHub's org lookup fails, they're left as
  they were. The GitHub token is used once and never stored. Sessions last 12
  hours so membership changes apply within a day. The hard-coded
  `trustHost: true` is gone: Auth.js now trusts the Host header only in
  development and uses `AUTH_URL` in production.
- **Alternatives**: match by email or org login (takeover risks above); store the
  GitHub token to refresh memberships later (a long-lived secret in every
  session); 30-day sessions (removed members keep access for a month).

## 15. GitHub sync: Postgres queue, stored snapshots, fetch only what analyzers read

- **Date**: 2026-12-04
- **Context**: Spec 02 needs a sync worker that is cheap on rate limits, works
  without inbound network access, and writes exactly what `pnpm seed` writes.
- **Decision**: Sync jobs live in a `SyncJob` table claimed with
  `FOR UPDATE SKIP LOCKED` (no pg-boss, no Redis). Each repo's analyzer-relevant
  files are stored in `SyncSnapshot` with the tree's ETag, so an unchanged repo
  costs one conditional request (a 304, which GitHub doesn't count) and blobs are
  only downloaded when their sha changes. Which files are relevant is decided by
  `fileNeed` in `packages/analyzers`, next to the analyzers, and a test proves
  analyzing only those files gives the same result for every fixture. Source files
  are kept as paths only (the language count needs no contents). A hash of the
  written rows is stored on `Org`; an unchanged sync writes no catalog rows at all.
  A repo that fails keeps its last snapshot and gets a warning. Orgs are created
  from the installation's account, matched by numeric id (decision 14).
- **Alternatives**: pg-boss (another dependency and schema for one job type);
  re-downloading every file each poll (rate limits); a scheduled CI job instead of
  a worker (needs the database reachable from GitHub).

## 16. CI status: workflows from files, runs from one request per repo, outside the rows hash

- **Date**: 2026-12-04
- **Context**: Spec 05 adds CI status from GitHub Actions. Which workflows exist is
  in repo files; whether they pass is live state that changes without any file
  changing. Monorepos have several workflows, each for some packages.
- **Decision**: A pure `workflows` analyzer turns `.github/workflows/*.yml` into
  `workflow` facts and decides which services each covers from the `push` trigger's
  `paths` filter (literal-prefix match against the service root; no filter means
  every service). Runs are fetched only by the sync: one conditional
  `GET /actions/runs?branch=<default>&per_page=100` per repo that has workflow
  files, keeping the highest `run_number` per workflow file and ignoring
  pull-request runs (GitHub's `branch=` also matches a PR from a branch named
  `main`). They go into a
  `CiRun` table written in the same `saveSync` transaction but not included in the
  rows hash, so a new run is stored without rewriting the catalog. A 403 (the App
  lacks Actions: Read) becomes a warning and keeps the stored runs. When a repo's
  files changed, the runs ETag is skipped (or cleared, if the runs couldn't be
  fetched) so runs of deleted workflows are dropped.
  Run URLs are stored only if they're `https://`.
- **Alternatives**: one request per workflow (`/workflows/{id}/runs`; an extra
  call per workflow and a workflow-id lookup); the check-runs API on the head
  commit (covers non-Actions CI too, but misses scheduled runs and needs a commit
  sha per repo); putting runs in the rows hash (every new run would rewrite every
  row); matching paths filters with a full glob engine (the literal prefix is
  enough to say which package folder a filter points into, and errs towards
  showing a workflow).

## 17. Blast radius from stored edges; CI filter in memory; worker as an opt-in Compose profile

- **Date**: 2026-12-04
- **Context**: Spec 06 adds a transitive "what breaks if this breaks" list, a CI
  status filter, and the sync worker to the production stack.
- **Decision**: The blast radius is a breadth-first walk over the org's internal
  `Dependency` rows at request time (a pure function in `@catalog/shared`), not a
  stored table: orgs have a few hundred edges at most, and it can't go stale.
  Dev dependencies count, since a broken shared package breaks its dependents'
  builds. The CI filter loads the matching services and filters by badge in
  memory, because the badge comes from a `Workflow`→`CiRun` join with no foreign
  key; unfiltered lists still page in SQL. The worker is a Compose service under
  profile `github`, so the default stack needs no GitHub App, with the private key
  mounted as a Compose secret (not an env value, not in the image) and the
  process running as uid 1000.
- **Alternatives**: a recursive CTE for the blast radius (faster at scale, harder
  to test and to make deterministic); storing each service's badge on `Service`
  (SQL filtering, but another thing the sync must keep in step); a separate
  worker image (smaller, but a second build target to maintain for one process).

## 18. The dev login turns off once GitHub sign-in is configured

- **Date**: 2026-12-08
- **Context**: The alpha's demo login stayed next to "Sign in with GitHub" in
  development. On a real org that's confusing (two ways in, one of them a fake
  user who sees fixture data) and the sign-in page still said "GitHub OAuth
  coming soon". CI's smoke test and the screenshot script still need a login
  without a GitHub account.
- **Decision**: `devLoginEnabled` is false whenever `AUTH_GITHUB_ID` and
  `AUTH_GITHUB_SECRET` are both set, whatever `AUTH_DEV_MODE` says (production
  still refuses `AUTH_DEV_MODE=1`). The sign-in page then shows only GitHub, the
  dev provider isn't registered, and `getSessionUser` treats a session for the
  seeded demo user as signed out, since sessions are JWTs and would otherwise
  last up to 12 hours. That check applies whenever the dev login is off, so
  unsetting `AUTH_DEV_MODE` (or `pnpm start`) also ends open demo sessions.
  Screenshots run with the GitHub variables blanked:
  `AUTH_GITHUB_ID= AUTH_GITHUB_SECRET= pnpm dev`.
- **Alternatives**: removing the dev login (CI and screenshots would need a fake
  GitHub OAuth flow, about half a day, days before the deadline, and the fixture
  org would be unreachable); hiding only the button (a demo session or a direct
  POST to the dev provider would still work).

## 19. Manifests: npm, Python and Go only

- **Date**: 2026-12-08
- **Context**: Dependencies and internal edges come from `package.json`,
  `pyproject.toml` and `go.mod`. Real orgs also have Rust, Java and Ruby repos;
  those show up as services without a language or dependencies.
- **Decision**: Keep the three for now (a repo without one still gets a language
  from its JS/TS, Python or Go files, but no dependencies). They cover most repos at the target size
  (orgs without a platform team), and each ecosystem needs its own name rules,
  monorepo discovery, fixtures and contract tests, not just a parser. Analyzers
  never run code, which rules out reading Gradle builds and Ruby `Gemfile`s
  faithfully: they are programs, and a guessed dependency is worse than none.
- **Alternatives**: `Cargo.toml` next (plain TOML with explicit workspaces, about
  an afternoon with the `add-analyzer` skill); `pom.xml` after it (XML, but parent
  POMs and modules to follow); pattern-matching Gradle and Ruby files (rejected:
  silently wrong edges).
