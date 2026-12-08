# 01 — GitHub OAuth sign-in

Status: draft (skeleton built against mocks; real login pending the OAuth app)
Owner: Karl

## Problem

The alpha's only login is a dev-only demo button, which production refuses by
design. Real users need to sign in with the identity their org already uses
(GitHub) and see exactly the orgs they belong to, without Catalog storing
passwords or GitHub tokens.

## Scope

- Auth.js GitHub provider, enabled when `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`
  are set. Once it is, the dev login is off (amended 2026-12-08, decision 18;
  originally it kept working alongside GitHub sign-in in development).
- On sign-in: read the user's GitHub orgs with their OAuth token, create or
  update the Catalog user (matched by GitHub user id), and set their Catalog
  memberships to the Catalog orgs connected to those GitHub orgs (matched by
  GitHub's numeric org id, stored as `Org.githubOrgId` when an org is connected).
- Sessions last 12 hours, so membership changes on GitHub apply within a day.
- Production URLs come from `AUTH_URL` (no blanket `trustHost`).
- Sign-in page shows "Sign in with GitHub" when configured.

## Out of scope

- The GitHub App and syncing repos (spec 02); creating Catalog orgs.
- Mapping GitHub teams to CODEOWNERS owners.
- Roles within an org (everyone is a `member`).

## Requirements

1. Users must be matched by GitHub user id, never by email (emails aren't proof
   of identity; linking by email would allow account takeover). No email is stored.
2. Orgs must be matched by GitHub's numeric org id, never the login: a renamed
   org's old login can be registered by someone else.
3. The GitHub access token must be used only during sign-in and never stored in
   the session or database.
4. If GitHub's org lookup fails, existing memberships must be kept, not dropped.
5. Leaving a GitHub org must remove the Catalog membership at the next sign-in.
6. The only requested scope is `read:org` (read-only; the public profile needs none).
7. In production, redirects must use `AUTH_URL`, not the request's Host header.

## Acceptance criteria

- [x] With `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET` set, `/api/auth/providers`
      lists `github` and the sign-in page shows "Sign in with GitHub" (verified
      manually with placeholder credentials).
- [x] Starting a GitHub sign-in redirects to `github.com` with only the
      `read:org` scope and `<AUTH_URL>/api/auth/callback/github` (verified manually).
- [x] GitHub orgs (paginated) become memberships in the Catalog orgs with the
      same `githubOrgId`; unknown orgs and matching logins with other ids are
      ignored (`github.test.ts`, `github-users.test.ts`, manual run against Postgres).
- [x] A failed org lookup or missing token keeps memberships; leaving an org
      removes it (`github-signin.test.ts`, `github-users.test.ts`).
- [x] The access token is passed only to the org lookup, and no email is stored
      (`github-signin.test.ts`, `github-users.test.ts`).
- [x] With GitHub sign-in configured, the sign-in page shows only "Sign in with
      GitHub", the dev provider isn't registered, and a demo-user session from
      before counts as signed out, even with `AUTH_DEV_MODE=1` (`auth.test.ts`,
      `dev-mode.test.ts`, `session.test.ts`, `signin/page.test.tsx`; checked in a
      browser). Without it,
      the dev login and `pnpm screenshots` work as before (CI smoke test).
- [ ] A real GitHub account signs in and lands on its org's catalog (needs the
      OAuth app and test org).
- [x] Production refuses to start without a valid `AUTH_URL` (`config.test.ts`).
- [ ] With `AUTH_URL` set in production, a request with a forged `Host` header
      still gets redirects to `AUTH_URL`.
- [ ] A GitHub user in no Catalog org sees the "no org" message, not a loop.

## Test plan

| Criterion | Test | Notes |
| --- | --- | --- |
| Provider + redirect | manual (`curl`) with placeholder credentials | automate in spec 04's e2e suite |
| Org lookup, pagination | `apps/web/lib/github.test.ts` | mocked `fetch` |
| Membership plan | `packages/db/src/github-users.test.ts` | pure function |
| Sign-in flow, token handling | `apps/web/lib/github-signin.test.ts` | injected dependencies |
| Real login | manual on the test org | after Break prep |
| Forged Host | e2e or `curl` against `next start` | |

Until spec 02 connects orgs automatically, test against a real org by setting
its id by hand: `UPDATE "Org" SET "githubOrgId" = '<numeric id>' WHERE id = '<slug>';`
(the numeric id is in `https://api.github.com/orgs/<login>`).

## Open questions

- GitHub only lists orgs that allow this OAuth app. Orgs with OAuth app access
  restrictions (the default for new orgs) need an owner to approve Catalog, or
  its members get no membership. Confirm on the test org; spec 02's GitHub App
  (user-to-server tokens) may avoid this.
- Memberships refresh at sign-in only; sessions last 12 hours. Re-check
  periodically instead?
- Should a GitHub user with no Catalog org be allowed to finish signing in (and
  see "no org"), or be rejected at GitHub's callback?
- `AUTH_TRUST_HOST=1` would turn Host-header trust back on; the startup check now
  requires `AUTH_URL` in production, so that combination never runs without it.
