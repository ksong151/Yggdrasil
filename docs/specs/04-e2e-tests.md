# 04 — End-to-end tests (Vitest + Puppeteer)

Status: draft (smoke test done)
Owner: Karl

## Problem

Unit and component tests can't see what only a real browser shows: the React
Flow graph rendering, the sign-in redirect chain with cookies, hydration errors,
or a broken client bundle. The alpha's final review found a redirect loop that
no unit test caught.

## Scope

- Run the existing `pnpm screenshots` flow in CI as a smoke test (done: CI job `smoke`).
- Grow it into a small Vitest + Puppeteer suite for the key flows, sharing the
  sign-in helper and page waits with `scripts/screenshots.ts`.
- Decision: Puppeteer instead of Playwright (already set up, no allowlist change).

## Out of scope

- Cross-browser testing (Chrome only).
- Visual diffing of screenshots.
- Driving real GitHub OAuth in a browser (GitHub login can't be automated);
  OAuth is covered by API tests with mocked GitHub.

## Requirements

1. The suite must run against a seeded dev server with `AUTH_DEV_MODE=1`.
2. Each test must wait for real fixture content, never fixed sleeps.
3. Failures must upload screenshots and the server log as CI artifacts.
4. The suite must finish in under 3 minutes in CI.

## Acceptance criteria

- [x] CI signs in through the dev login and captures the 5 key pages, failing on
      any error overlay, error text, or empty state (job `smoke`). Waits are on page
      content, never fixed sleeps; a failing page is saved as `FAILED-<file>.png`.
- [ ] Typing in the catalog search narrows the visible rows (checked in the DOM).
- [ ] Clicking a graph node focuses it; clicking it again opens its service page.
- [ ] Signing out, then opening a service page, lands on `/signin`.
- [ ] A stale session (user deleted) lands on `/signin`, not a redirect loop.

## Test plan

| Criterion | Test file | Fixtures |
| --- | --- | --- |
| Smoke | CI job `smoke` (`scripts/screenshots.ts`) | seeded `acme` |
| Search, graph, sign-out, stale session | `e2e/*.test.ts` (new Vitest project, `pnpm e2e`) | seeded `acme` |

## Open questions

- Run the e2e suite on every PR or only on `main`? Default: every PR, it's small.
