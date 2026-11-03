---
name: add-endpoint
description: Scaffold a Next.js API route in apps/web/app/api with zod-validated input/output, 401/403/404 handling, tests for each status code, and a row in the CLAUDE.md API table.
---

# add-endpoint

## Steps

1. Confirm a spec in `docs/specs/` covers the route.
2. Create `apps/web/app/api/<path>/route.ts`. In order:
   1. Parse params/query/body with a zod schema from `packages/shared`.
      Invalid → **400** with the zod issues.
   2. Check the session. None → **401**.
   3. Check the user belongs to the org being read. Not a member → **403**.
   4. Load from Postgres via `packages/db` only (no GitHub calls, no analyzers).
      Record missing → **404**.
   5. Validate the response with its zod output schema, then return **200**.
3. Add `route.test.ts` next to it with one test per status: 200, 400, 401,
   403, 404. Each test must fail if its check were removed.
4. Add a row to the API table in `CLAUDE.md` (and copy to `AGENTS.md`):
   `| GET | /api/orgs/[org]/services | session + member | Service[] |`
5. Run `pnpm check`. Commit: `feat(api): <method> <path>`.

## Skeleton

```ts
export async function GET(req: Request, ctx: { params: Promise<Params> }) {
  const parsed = ParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const session = await getSession(req);
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });
  if (!(await isOrgMember(session.userId, parsed.data.org)))
    return Response.json({ error: "forbidden" }, { status: 403 });
  const record = await db.service.findFirst({ where: { /* ... */ } });
  if (!record) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(OutputSchema.parse(toDto(record)));
}
```

Names (`getSession`, `isOrgMember`) are defined in the alpha; use what exists.
