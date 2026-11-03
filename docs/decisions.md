# Decisions

Newest last. Each entry: context, decision, alternatives considered.

## 1. Alpha runs on fixture data with a dev-only login

- **Date**: 2026-11-03
- **Context**: The alpha has to prove the core loop (repo files → facts →
  Postgres → pages) quickly. Real GitHub sync needs a GitHub App, credentials,
  and rate-limit handling, and OAuth needs registered apps and secrets, none
  of which an unattended agent session can or should set up.
- **Decision**: The alpha reads fake org repos from `fixtures/orgs/` via
  `pnpm seed`, and uses a dev-only login (enabled only in development/test)
  that signs in as a fixture user. The pages and API are built exactly as they
  will be with real data: they read only from Postgres.
- **Alternatives**:
  - Sync a real GitHub org from day one: blocked on credentials, slower, and
    makes tests depend on the network.
  - GitHub OAuth from day one: needs secrets and a registered app; adds no
    signal about whether the catalog itself is useful.
  - No auth at all in alpha: would skip the 401/403 paths that every route
    must get right later.
