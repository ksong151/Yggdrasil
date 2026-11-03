---
name: write-spec
description: Turn a Catalog feature request into a numbered spec in docs/specs/ with testable acceptance criteria. Use before starting any new feature.
---

# write-spec

Every feature starts as a spec. Write it before any code.

## Steps

1. Pick the next free number: `ls docs/specs/` and take the highest `NN` + 1
   (two digits, ignore `TEMPLATE.md`).
2. Choose a short kebab-case slug, e.g. `codeowners-teams`.
3. Copy `docs/specs/TEMPLATE.md` to `docs/specs/NN-<slug>.md` and fill every section:
   - **Problem**: who is stuck and why, in 2–4 sentences.
   - **Scope / Out of scope**: bullets. Out of scope is mandatory.
   - **Requirements**: numbered, each one sentence with "must".
   - **Acceptance criteria**: `- [ ]` checklist. Each item names an input and
     an observable result, so a test can check it. Reject vague items like
     "works well" or "is fast".
   - **Test plan**: which test file covers which criterion; which fixtures are
     needed (add missing ones under `fixtures/orgs/`).
   - **Open questions**: anything you assumed. Don't leave it empty silently;
     write "None" if there are none.
4. Respect the architecture in `CLAUDE.md`: pages read only from Postgres, and
   the LLM never supplies owners, dependencies, or CI status.
5. If the spec makes a non-obvious choice, add an entry to `docs/decisions.md`.
6. Commit the spec alone: `docs(specs): NN-<slug>`.

## Done when

- File exists at `docs/specs/NN-<slug>.md` with no template placeholders left.
- Every acceptance criterion is testable and listed in the test plan.
