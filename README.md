# Catalog

A self-hostable service catalog for GitHub orgs of 5–20 teams that have no
platform team. It builds itself from files already in each repo (`CODEOWNERS`,
`package.json`, `pyproject.toml`, `go.mod`, `README.md`, `docs/`, GitHub Actions
workflows) instead of a hand-maintained registry, and every fact links to the
file it came from.

![A service page: owners, dependencies, docs and their sources](docs/alpha/03-service-page.png)

## What it shows

- **Owners** from `CODEOWNERS`, with the line that matched; a low-confidence
  guess from the manifest when there's no `CODEOWNERS` entry.
- **Dependencies** (npm, Python, Go), with the services in the same org linked:
  "used by", a dependency graph, and the **blast radius**, i.e. everything that
  depends on a service directly or through others.
- **Docs**: every Markdown file in the service (README, `docs/`, runbooks).
- **CI status**: each GitHub Actions workflow that runs for the service (monorepo
  path filters included) with its latest default-branch run; filter the catalog
  by failing, running or passing.
- **Freshness**: when the org was last synced from GitHub, and a "Sync now" button.

People sign in with GitHub and see only the orgs they belong to (a demo login
exists for trying it without GitHub, and turns off once GitHub sign-in is set
up). Catalog reads repos through a read-only GitHub App during syncs; pages and
the API read only the database and never call GitHub or an LLM.

## Try it

Node 22, pnpm 10 (`corepack enable`) and Postgres 16 (or Docker):

```bash
pnpm run setup
```

```bash
pnpm dev
```

Open http://localhost:3000 and sign in as the demo user to browse a fictional
fixture org. To catalog a real org, create a GitHub App and run `pnpm sync`:
see [docs/alpha/RUN_LOCALLY.md](docs/alpha/RUN_LOCALLY.md). Once GitHub sign-in
is set up, the demo login turns off.

To self-host with Docker Compose (HTTPS and the sync worker are optional
profiles), see [deploy/README.md](deploy/README.md).

## How it works

```
GitHub org ──> sync worker (runs analyzers) ──> Postgres ──> Next.js app + API
                 `pnpm seed` runs the same pipeline over fixtures/ instead
```

Analyzers are pure functions from repo files to facts, each citing its source
file; the worker fetches only the files they read and skips unchanged repos.
Pages and the API read only from Postgres.

| Path | What's there |
| --- | --- |
| `apps/web` | Next.js app and API routes |
| `apps/worker` | GitHub sync: `pnpm sync` (once) and `pnpm worker` (queue + polling) |
| `packages/analyzers` | The analyzers and their contract |
| `packages/github` | GitHub App client and a fake GitHub for tests |
| `packages/db` | Prisma schema, migrations and queries |
| `fixtures/orgs/` | Fake org repos for tests and the demo |
| `docs/specs/` | One spec per feature |
| `docs/decisions.md` | Why things are the way they are |

## Limits

- Only npm, Python and Go manifests are read. Rust, Java and Ruby repos appear
  without dependencies, and get a language only from any JS/TS, Python or Go
  files they also contain ([decision 19](docs/decisions.md)).
- CI status covers GitHub Actions on the default branch only.
- No LLM summaries yet (planned as optional and off by default).
- The Docker deployment is a preview, tested in CI but not yet run for a real team.

## Development

`pnpm check` runs lint, formatting, type checks and the unit tests; `pnpm test:db`
runs the Postgres integration tests. Contributor and agent notes are in
[CLAUDE.md](CLAUDE.md), progress in [PROGRESS.md](PROGRESS.md).

## License

MIT, see [LICENSE](LICENSE).
