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
