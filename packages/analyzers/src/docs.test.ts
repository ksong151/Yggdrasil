import { describe, expect, it } from "vitest";
import { docsAnalyzer, parseMarkdown } from "./docs";
import { repoByName } from "../test/fixtures";

const run = (repo: string, root = "") =>
  docsAnalyzer({ repo, root, files: repoByName(repo).files });

describe("docsAnalyzer", () => {
  it("lists README first, then other docs, with titles and excerpts", () => {
    const facts = run("admin-console").facts;
    expect(facts.map((f) => (f.kind === "doc" ? [f.path, f.title] : null))).toEqual([
      ["README.md", "Admin console"],
      ["docs/architecture.md", "Architecture"],
      ["docs/runbook.md", "Admin console runbook"],
    ]);
    expect(facts[0]).toMatchObject({
      excerpt:
        "Where support agents issue refunds and merchandisers edit products. Access requires the admin-console group in the identity provider.",
      source: { repo: "admin-console", path: "README.md" },
    });
  });

  it("scopes docs to a monorepo package folder", () => {
    const facts = run("storefront", "packages/checkout-api").facts;
    expect(facts.map((f) => f.source.path)).toEqual([
      "packages/checkout-api/README.md",
      "packages/checkout-api/docs/runbook.md",
    ]);
  });

  it("skips generated and dependency folders", () => {
    const facts = docsAnalyzer({
      repo: "r",
      root: "",
      files: {
        "README.md": "# R\n",
        "node_modules/pkg/README.md": "# dep\n",
        "dist/README.md": "# built\n",
        "src/generated/api.md": "# gen\n",
        ".github/pull_request_template.md": "# PR\n",
      },
    }).facts;
    expect(facts.map((f) => f.source.path)).toEqual(["README.md"]);
    expect(run("nested-monorepo", "apps/api").facts).toEqual([]);
  });

  it("falls back to the filename when there is no heading", () => {
    expect(run("broken-manifests").facts).toEqual([
      {
        kind: "doc",
        title: "README",
        path: "README.md",
        excerpt: "No heading here, just a sentence about nothing in particular.",
        source: { repo: "broken-manifests", path: "README.md" },
      },
    ]);
  });
});

describe("parseMarkdown", () => {
  it("handles setext headings, front matter, code fences and inline markup", () => {
    const md = [
      "---",
      "title: ignored",
      "---",
      "Setext Title",
      "============",
      "",
      "```sh",
      "pnpm dev",
      "```",
      "",
      "See **the** [guide](https://example.com) and `pnpm check`.",
    ].join("\n");
    expect(parseMarkdown(md, "x")).toEqual({
      title: "Setext Title",
      excerpt: "See the guide and pnpm check.",
    });
  });

  it("truncates long excerpts at a word boundary", () => {
    const { excerpt } = parseMarkdown(`# T\n\n${"word ".repeat(80)}`, "x");
    expect(excerpt.length).toBeLessThanOrEqual(201);
    expect(excerpt.endsWith("word…")).toBe(true);
  });

  it("returns an empty excerpt for heading-only files", () => {
    expect(parseMarkdown("# Only a title\n", "x")).toEqual({ title: "Only a title", excerpt: "" });
  });
});
