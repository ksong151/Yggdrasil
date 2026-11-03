---
name: add-analyzer
description: Scaffold a new pure analyzer in packages/analyzers (source file, registration, fixtures including a malformed case, unit tests). Use when adding support for a new repo file type.
---

# add-analyzer

Follow `packages/analyzers/CONTRACT.md`: pure (no network, DB, clock,
randomness), never throws, every fact cites `{ repo, path }`, scoped to `root`.

## Steps

1. Confirm there is a spec in `docs/specs/` for this analyzer (else run `write-spec`).
2. Create `packages/analyzers/src/<name>.ts` from `template.ts` in this folder.
   - Input: `RepoFiles` (`repo`, service `root`, whole-repo `files` map).
   - Output: `{ facts, warnings }`. Malformed input → no facts + a warning.
   - Wrap parsing in `try/catch`; never let an exception escape.
3. Register it in `packages/analyzers/src/registry.ts` so the seed script,
   the contract test, and (later) the worker pick it up.
4. Add fixtures under `fixtures/orgs/<org>/<repo>/` that exercise it:
   - a normal case,
   - a missing-file case (repo without the file),
   - **one malformed case** (invalid syntax or wrong shape),
   - a monorepo case if the file can appear in subdirectories.
5. Add `packages/analyzers/src/<name>.test.ts` covering each fixture. Assert
   exact facts, including `source.path`, not just counts.
6. Run `pnpm check` and fix everything it reports.
7. Commit: `feat(analyzers): <name> analyzer`.

## Checklist

- [ ] No imports of `fs`, `fetch`, Prisma, `Date`, or `Math.random`
- [ ] Every fact has `source: { repo, path }`
- [ ] Malformed fixture produces a warning, not a throw
- [ ] Registered in `registry.ts` (the contract test then covers it)
