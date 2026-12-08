# Setup handoff (for the alpha session)

> Historical: written before the alpha, kept as a record of how the agent tooling
> was set up. That tooling is all merged into `main` and still in use.

Setup branch: `claude/zen-dirac-3ricgm` (commit `chore(setup): agent tooling for alpha`).
Pull it in before starting the alpha; it may not be merged into `main` yet.

## Created

- `.claude/settings.json` — attribution off, deny rules (force-push, push to main, `--no-verify`, merge, secrets, `.env`, editing settings/hooks), hooks wiring.
- `.claude/hooks/check-before-commit.sh` — runs `pnpm -s check` before any `git commit`; exit 2 blocks.
- `.claude/hooks/session-start.sh` — cloud only: starts Postgres, runs `pnpm install`.
- `.claude/skills/` — `write-spec`, `add-analyzer` (+ `template.ts`), `add-endpoint`, `log-ai-usage`.
- `.claude/agents/` — `reviewer` (read-only), `test-writer`.
- `CLAUDE.md` = `AGENTS.md` — project context and rules (includes an empty API table).
- `docs/specs/TEMPLATE.md`, `docs/specs/00-alpha.md` — spec workflow and the alpha spec.
- `docs/decisions.md` — decision 1: fixture data + dev-only login.
- `docs/ai-usage-log.md` — log format + first entry.
- `.github/pull_request_template.md`, `PROGRESS.md`.

## What the alpha must do first

1. Add a root `package.json` with a `check` script. Until it exists, the
   pre-commit hook is a no-op (it exits 0 when no `"check"` is found).
2. Make `check` include `cmp CLAUDE.md AGENTS.md` (CLAUDE.md promises this).
3. Write `packages/analyzers/CONTRACT.md` (the `add-analyzer` skill and template
   refer to it; the template's type names are placeholders to align with it).
4. Add `pnpm setup`, `dev`, `seed`, `screenshots` as listed in `CLAUDE.md`.

## Verified

- Both hooks are executable and pass `bash -n`; `{"tool_input":{"command":"ls"}}` → exit 0.
- `.claude/settings.json` parses with `jq`.
- `CLAUDE.md` and `AGENTS.md` are byte-identical.
- All skill and agent files have `name` + `description` frontmatter.

## Not done / caveats

- No application code, `package.json`, or lockfile (by design).
- `service postgresql start` was run manually in this container and brought
  Postgres 16 online on port 5432; the hook itself fires on the next session start.
- Needs human (see PR): Figma MCP, read-only Postgres MCP.
- Code review is the in-session `reviewer` subagent only; there is no CI review bot.
