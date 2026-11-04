---
name: add-endpoint
description: Scaffold a Next.js API route in apps/web/app/api with zod-validated input/output, 401/403/404 handling, tests for each status code, and a row in the CLAUDE.md API table.
---

# add-endpoint

## Steps

1. Confirm a spec in `docs/specs/` covers the route.
2. Create `apps/web/app/api/<path>/route.ts`. In order (so callers without a
   session learn nothing):
   1. `requireUser()` from `apps/web/lib/api.ts`. No session → **401**.
   2. Parse the query/body with a zod schema from `packages/shared/src/dto.ts`
      (`parseQuery`). Invalid → **400** with the zod issues.
   3. Unknown org or record → **404**.
   4. `requireMember(orgId)`. Not a member → **403**.
   5. Load from Postgres via `@catalog/db` queries only (no GitHub calls, no
      analyzers), parse with the zod output schema, return **200**.
3. Add `route.test.ts` next to it with one test per status: 200, 400, 401,
   403, 404, using the mocks in `apps/web/test/api-mocks.ts`. Each test must
   fail if its check were removed.
4. Add a row to the API table in `CLAUDE.md` (and copy to `AGENTS.md`):
   `| GET | /api/orgs/[org]/services | session + member | Service[] |`
5. Run `pnpm check`. Commit: `feat(api): <method> <path>`.

## Example

See `apps/web/app/api/orgs/[orgId]/services/route.ts` and its `route.test.ts`.
