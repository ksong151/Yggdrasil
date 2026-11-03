# Progress

Agents update this at the end of every session.

## Done

- Agent tooling: `.claude/` settings, hooks, skills, subagents; `CLAUDE.md`/`AGENTS.md`; specs workflow; decision log; AI usage log; PR template.

## Next

- Alpha per `docs/specs/00-alpha.md`. Start by adding the root `package.json` with a `check` script (including `cmp CLAUDE.md AGENTS.md`).

## Blocked / needs human

- CI agentic review (needs Anthropic API key as a GitHub Actions secret).
- Figma MCP (needs Figma connected in Karl's Claude account).
- Read-only Postgres MCP (choose server after schema exists).
- Branch protection on `main`.
