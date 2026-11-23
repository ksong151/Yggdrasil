// Edge cases found by the reviewer subagent on tasks 5–9.
import { describe, expect, it } from "vitest";
import type { Fact } from "@catalog/shared";
import { discoverServices, displayName, globToRegExp } from "./discovery";
import { parseMarkdown } from "./docs";
import { analyzeOrg, uniqueSlugs } from "./pipeline";
import { stackAnalyzer } from "./stack";
import { acmeRepos } from "../test/fixtures";

const repo = (name: string, files: Record<string, string>) => ({
  metadata: { name, description: "", defaultBranch: "main" },
  files,
});
const pkg = (name: string, extra: object = {}) => JSON.stringify({ name, ...extra });

describe("workspace globs", () => {
  it("supports *, ? and ** (including zero folders)", () => {
    expect(globToRegExp("packages/*").test("packages/web")).toBe(true);
    expect(globToRegExp("packages/*").test("packages/a/b")).toBe(false);
    expect(globToRegExp("svc-?").test("svc-a")).toBe(true);
    expect(globToRegExp("svc-?").test("svc-ab")).toBe(false);
    expect(globToRegExp("a/**/b").test("a/b")).toBe(true);
    expect(globToRegExp("a/**/b").test("a/x/y/b")).toBe(true);
    expect(globToRegExp("**/pkg").test("pkg")).toBe(true);
  });

  it("applies negated globs", () => {
    const { services } = discoverServices(
      repo("mono", {
        "package.json": pkg("root", { workspaces: ["packages/*", "!packages/examples"] }),
        "packages/api/package.json": pkg("@m/api"),
        "packages/examples/package.json": pkg("@m/examples"),
      }),
    );
    expect(services.map((s) => s.root)).toEqual(["packages/api"]);
  });

  it("warns when a workspace package's manifest can't be parsed", () => {
    const { services, warnings } = discoverServices(
      repo("mono", {
        "package.json": pkg("root", { workspaces: ["packages/*"] }),
        "packages/api/package.json": pkg("@m/api"),
        "packages/broken/package.json": "{ nope",
      }),
    );
    expect(services.map((s) => s.root)).toEqual(["packages/api"]);
    expect(warnings).toEqual([
      expect.objectContaining({
        source: { repo: "mono", path: "packages/broken/package.json" },
        message: expect.stringMatching(/^workspace package skipped: package.json: invalid JSON/),
      }),
    ]);
  });
});

describe("service names and slugs", () => {
  it("skips a Go major-version suffix and npm scopes", () => {
    expect(displayName("github.com/acme/foo/v2")).toBe("foo");
    expect(displayName("@acme/web")).toBe("web");
  });

  it("makes colliding slugs unique (roots, same-repo packages, repo-prefix clashes)", () => {
    const s = (slug: string, repo: string, root = "") => ({
      slug,
      name: slug,
      repo,
      root,
      description: null,
      manifestPath: null,
    });
    const slugs = uniqueSlugs([
      s("foo-bar", "foo.bar"),
      s("foo-bar", "foo-bar"),
      s("web", "mono", "apps/a"),
      s("web", "mono", "apps/b"),
      s("mono-web", "other"),
    ]).map((x) => x.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs).toEqual([
      "foo-bar-foo-bar",
      "foo-bar-foo-bar-2",
      "mono-web",
      "mono-apps-b",
      "other-mono-web",
    ]);
  });
});

describe("docs excerpts", () => {
  it("keeps the intro when it follows the heading without a blank line", () => {
    expect(parseMarkdown("# Title\nFirst sentence.\n", "x").excerpt).toBe("First sentence.");
  });

  it("skips badge rows", () => {
    const md = "# T\n\n[![CI](https://example.com/b.svg)](https://example.com/ci)\n\nReal intro.\n";
    expect(parseMarkdown(md, "x").excerpt).toBe("Real intro.");
  });

  it("leaves snake_case names alone but strips emphasis", () => {
    expect(parseMarkdown("Use acme_py_common, _really_.\n", "x").excerpt).toBe(
      "Use acme_py_common, really.",
    );
  });
});

describe("stack details", () => {
  const facts = (files: Record<string, string>): Fact[] =>
    stackAnalyzer({ repo: "r", root: "", files }).facts;

  it("prefers runtime dependencies when picking a framework", () => {
    const f = facts({
      "package.json": pkg("lib", {
        dependencies: { express: "1" },
        devDependencies: { react: "1" },
      }),
    });
    expect(f.find((x) => x.kind === "framework")).toMatchObject({ value: "Express" });
  });

  it("drops go.mod indirect requires", () => {
    const f = facts({
      "go.mod":
        "module example.com/x\n\nrequire (\n\tgithub.com/a/b v1.0.0\n\tgithub.com/c/d v1.0.0 // indirect\n)\n",
    });
    expect(
      f.filter((x) => x.kind === "dependency").map((x) => x.kind === "dependency" && x.name),
    ).toEqual(["github.com/a/b"]);
  });

  it("treats only tooling extras as dev dependencies", () => {
    const f = facts({
      "pyproject.toml":
        '[project]\nname = "x"\n[project.optional-dependencies]\npostgres = ["psycopg"]\ntest = ["pytest"]\n',
    });
    const scopes = Object.fromEntries(
      f.flatMap((x) => (x.kind === "dependency" ? [[x.name, x.scope]] : [])),
    );
    expect(scopes).toEqual({ psycopg: "runtime", pytest: "dev" });
  });

  it("ignores files whose extension is an Object prototype key", () => {
    expect(facts({ "x.constructor": "", "y.toString": "" })).toEqual([]);
  });
});

describe("malformed files in the seeded acme org", () => {
  const org = analyzeOrg(acmeRepos());
  const warnings = org.services.flatMap((s) =>
    s.warnings.map((w) => `${w.source.repo}:${w.source.path}`),
  );

  it("warns about them without losing the service's other facts", () => {
    expect(warnings).toEqual(["data-pipelines:package.json", "legacy-reports:CODEOWNERS"]);
    const pipelines = org.services.find((s) => s.slug === "data-pipelines");
    expect(pipelines?.facts.find((f) => f.kind === "language")).toMatchObject({ value: "Python" });
  });
});

describe("duplicate package publishers in an org", () => {
  it("warns on the service whose package is shadowed", () => {
    const org = analyzeOrg([
      repo("ui-kit", { "package.json": pkg("@acme/ui-kit") }),
      repo("ui-kit-fork", { "package.json": pkg("@acme/ui-kit") }),
    ]);
    const fork = org.services.find((s) => s.slug === "ui-kit-fork");
    expect(fork?.warnings).toEqual([
      {
        source: { repo: "ui-kit-fork", path: "package.json" },
        message:
          'package "@acme/ui-kit" is also published by ui-kit; dependencies on it resolve to ui-kit',
      },
    ]);
    expect(org.services.find((s) => s.slug === "ui-kit")?.warnings).toEqual([]);
  });

  it("resolves dependencies to the publisher the warning names", () => {
    const org = analyzeOrg([
      repo("ui-kit", { "package.json": pkg("@acme/ui-kit") }),
      repo("ui-kit-fork", { "package.json": pkg("@acme/ui-kit") }),
      repo("web", { "package.json": pkg("web", { dependencies: { "@acme/ui-kit": "1" } }) }),
    ]);
    expect(org.edges.map((e) => `${e.from}->${e.to}`)).toEqual(["web->ui-kit"]);
  });
});
