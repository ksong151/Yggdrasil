import { describe, expect, it } from "vitest";
import { servicesWhere } from "./queries";

describe("servicesWhere", () => {
  it("scopes to the org with no filters", () => {
    expect(servicesWhere("acme", { page: 1 })).toEqual({ orgId: "acme", AND: [] });
  });

  it("searches name, description and owners case-insensitively, and ANDs filters", () => {
    expect(
      servicesWhere("acme", { q: "pay", owner: "@acme/payments", language: "Go", page: 1 }),
    ).toEqual({
      orgId: "acme",
      AND: [
        {
          OR: [
            { name: { contains: "pay", mode: "insensitive" } },
            { description: { contains: "pay", mode: "insensitive" } },
            { owners: { some: { handle: { contains: "pay", mode: "insensitive" } } } },
          ],
        },
        { owners: { some: { handle: "@acme/payments" } } },
        { language: "Go" },
      ],
    });
  });
});
