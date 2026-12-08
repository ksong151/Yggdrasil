import { describe, expect, it } from "vitest";
import { filterByCi, servicesWhere, toCi, toGraph, toWarnings } from "./queries";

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

describe("toGraph", () => {
  const svc = (id: string, deps: { internal: boolean; targetServiceId: string | null }[] = []) => ({
    id,
    name: id,
    language: "TypeScript",
    owners: [
      { handle: "@acme/team", confidence: "high" },
      { handle: "someone@example.com", confidence: "low" },
    ],
    dependencies: deps,
  });

  it("draws edges only for internal dependencies on known services", () => {
    const g = toGraph([
      svc("web", [
        { internal: true, targetServiceId: "ui-kit" },
        { internal: false, targetServiceId: null }, // react, from npm
        { internal: true, targetServiceId: "other-org.svc" }, // not in this graph
        { internal: true, targetServiceId: "web" }, // self
        { internal: true, targetServiceId: "ui-kit" }, // duplicate (dev + runtime)
      ]),
      svc("ui-kit"),
    ]);
    expect(g.edges).toEqual([{ id: "web->ui-kit", source: "web", target: "ui-kit" }]);
    expect(g.nodes.map((n) => n.id)).toEqual(["web", "ui-kit"]);
  });

  it("labels nodes with high-confidence owners only", () => {
    expect(toGraph([svc("web")]).nodes[0]?.owners).toEqual(["@acme/team"]);
  });
});

describe("toWarnings", () => {
  const fact = (kind: string, path: string, line: number | null, data: unknown) => ({
    kind,
    data,
    sourcePath: path,
    sourceLine: line,
  });

  it("keeps only warning facts, sorted by file and line, citing the repo", () => {
    expect(
      toWarnings("legacy", [
        fact("owner", "CODEOWNERS", 1, { handle: "@x" }),
        fact("warning", "package.json", null, { message: "invalid JSON" }),
        fact("warning", "CODEOWNERS", 5, { message: "second" }),
        fact("warning", "CODEOWNERS", 2, { message: "first" }),
      ]),
    ).toEqual([
      { message: "first", source: { repo: "legacy", path: "CODEOWNERS", line: 2 } },
      { message: "second", source: { repo: "legacy", path: "CODEOWNERS", line: 5 } },
      { message: "invalid JSON", source: { repo: "legacy", path: "package.json", line: null } },
    ]);
  });

  it("falls back to a generic message when the stored data has none", () => {
    expect(toWarnings("r", [fact("warning", "go.mod", null, null)])[0]?.message).toBe(
      "unreadable file",
    );
    expect(toWarnings("r", [fact("warning", "go.mod", null, { message: "" })])[0]?.message).toBe(
      "unreadable file",
    );
  });
});

describe("toCi", () => {
  const workflow = (path: string, name = path) => ({
    name,
    path,
    triggers: ["push"],
    jobs: ["test"],
    sourcePath: path,
  });
  const run = (
    repo: string,
    workflowPath: string,
    conclusion: string | null,
    status = "completed",
  ) => ({
    repo,
    workflowPath,
    runNumber: 7,
    status,
    conclusion,
    headSha: "abc1234def",
    url: "https://github.com/acme/storefront/actions/runs/1",
    updatedAt: new Date("2026-12-01T14:03:00Z"),
  });

  it("joins workflows to runs by repo + path, sorted by path, null when no run", () => {
    const ci = toCi(
      "storefront",
      [workflow(".github/workflows/release.yml"), workflow(".github/workflows/ci.yml", "Web CI")],
      [
        run("storefront", ".github/workflows/ci.yml", "failure"),
        // Same file name in another repo: never joined.
        run("other-repo", ".github/workflows/release.yml", "success"),
      ],
    );
    expect(ci).toEqual([
      {
        name: "Web CI",
        path: ".github/workflows/ci.yml",
        triggers: ["push"],
        jobs: ["test"],
        source: { repo: "storefront", path: ".github/workflows/ci.yml", line: null },
        run: {
          state: "failing",
          status: "completed",
          conclusion: "failure",
          url: "https://github.com/acme/storefront/actions/runs/1",
          runNumber: 7,
          headSha: "abc1234def",
          updatedAt: "2026-12-01T14:03:00.000Z",
        },
      },
      {
        name: ".github/workflows/release.yml",
        path: ".github/workflows/release.yml",
        triggers: ["push"],
        jobs: ["test"],
        source: { repo: "storefront", path: ".github/workflows/release.yml", line: null },
        run: null,
      },
    ]);
  });

  it("marks a run that hasn't finished as running", () => {
    const [w] = toCi(
      "r",
      [workflow(".github/workflows/ci.yml")],
      [run("r", ".github/workflows/ci.yml", null, "in_progress")],
    );
    expect(w?.run?.state).toBe("running");
  });
});

describe("filterByCi (spec 06)", () => {
  const items = [
    { id: "a", ci: "failing" as const },
    { id: "b", ci: "passing" as const },
    { id: "c", ci: null },
    { id: "d", ci: "running" as const },
    { id: "e", ci: "failing" as const },
  ];
  it("keeps only services with that badge", () => {
    expect(filterByCi(items, "failing").map((i) => i.id)).toEqual(["a", "e"]);
    expect(filterByCi(items, "running").map((i) => i.id)).toEqual(["d"]);
    expect(filterByCi(items, "passing").map((i) => i.id)).toEqual(["b"]);
  });
  it("treats none as no badge", () => {
    expect(filterByCi(items, "none").map((i) => i.id)).toEqual(["c"]);
  });
});
