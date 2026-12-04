# Analyzer contract

An analyzer turns repo files into facts. Types live in `@catalog/shared`
(`packages/shared/src/facts.ts`).

```ts
type Analyzer = (files: RepoFiles) => AnalyzerResult;

interface RepoFiles {
  repo: string; // repo name, e.g. "storefront"
  root: string; // service folder, "" for the repo root
  files: Readonly<Record<string, string>>; // whole repo: repo-relative path -> text
}

interface AnalyzerResult {
  facts: Fact[]; // owner | language | framework | package | dependency | doc | workflow
  warnings: AnalyzerWarning[]; // { message, source } for malformed or ambiguous input
}
```

## Rules

1. **Pure.** No network, filesystem, database, clock (`Date`), randomness
   (`Math.random`), or environment variables. Same input → same output.
   Don't mutate `files`.
2. **Never throws.** Malformed input produces no facts from that file plus a
   warning pointing at it. Wrap every parser call.
3. **Every fact cites its source** as `{ repo, path, line? }`, where `path` is
   a key of `files` (repo-relative, even for monorepo services).
4. **Scoped to `root`.** Only look at files under `root` (plus repo-level
   files the analyzer documents, e.g. CODEOWNERS). Discovery decides roots.
5. **Stable order.** Sort facts deterministically (by path, then name).
6. **No cross-repo knowledge.** Analyzers see one repo. Org-wide steps such
   as marking dependencies internal run afterwards in `resolve.ts`.

Third-party parsers are fine if the functions you call are pure
(`codeowners-utils`' `parse`/`matchFile`, `yaml`, `@iarna/toml`).

## Adding one

Use the `add-analyzer` skill: create `src/<name>.ts`, register it in
`src/registry.ts`, add fixtures (including a malformed case), unit tests, and
run `pnpm check`.

## Enforcement

- `test/contract.test.ts` runs every registered analyzer against every
  fixture repo (and every discovered service root) through
  `contractViolations` in `test/contract.ts`. Each input is run twice: deep-frozen,
  with `fetch`, `Math.random` and `Date.now` trapped, the fake clock at two
  different times, and the file keys in reverse order on the second run.
  The test fails on any throw, any trapped call (even if caught), differing
  output, or a fact citing a path that isn't in `files` or is outside `root`
  (repo-level CODEOWNERS and `.github/workflows/*` files excepted). Self-tests prove each check fires.
- ESLint forbids `fs`, `http(s)`, `child_process`, Prisma, `fetch`,
  `Math.random`, `Date.now`, `new Date()` and `process.env` in
  `packages/analyzers/src/`. The fixture loader lives in `loader/`, outside it.
