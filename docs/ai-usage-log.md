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
