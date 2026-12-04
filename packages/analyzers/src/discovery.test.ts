import { describe, expect, it } from "vitest";
import { discoverServices } from "./discovery";
import { analyzeOrg } from "./pipeline";
import { acmeRepos, repoByName } from "../test/fixtures";

describe("discoverServices", () => {
  it("treats an ordinary repo as one service at the root", () => {
    expect(discoverServices(repoByName("inventory-service")).services).toEqual([
      {
        slug: "inventory-service",
        name: "inventory-service",
        repo: "inventory-service",
        root: "",
        description: "Source of truth for stock levels across warehouses.",
        manifestPath: "go.mod",
      },
    ]);
  });

  it("splits a pnpm monorepo into one service per package with a manifest", () => {
    const { services, warnings } = discoverServices(repoByName("storefront"));
    expect(warnings).toEqual([]);
    expect(services.map((s) => [s.slug, s.root, s.manifestPath])).toEqual([
      ["cart-widget", "packages/cart-widget", "packages/cart-widget/package.json"],
      ["checkout-api", "packages/checkout-api", "packages/checkout-api/package.json"],
      ["storefront-web", "packages/web", "packages/web/package.json"],
    ]);
    expect(services[1]?.description).toBe("Checkout and payment orchestration API.");
  });

  it("supports npm workspaces and ignores folders without a manifest or outside the globs", () => {
    const { services } = discoverServices(repoByName("nested-monorepo"));
    expect(services.map((s) => s.root)).toEqual(["apps/api", "libs/shared"]);
  });

  it("still yields a root service for a repo with only broken manifests", () => {
    const { services } = discoverServices(repoByName("broken-manifests"));
    expect(services.map((s) => [s.root, s.manifestPath])).toEqual([["", null]]);
  });

  it("warns on an invalid pnpm-workspace.yaml and falls back to a single service", () => {
    const { services, warnings } = discoverServices({
      metadata: { name: "r", description: "", defaultBranch: "main" },
      files: { "pnpm-workspace.yaml": "packages: [unclosed", "package.json": "{}" },
    });
    expect(services.map((s) => s.root)).toEqual([""]);
    expect(warnings[0]?.source).toEqual({ repo: "r", path: "pnpm-workspace.yaml" });
  });
});

describe("analyzeOrg on the acme fixtures", () => {
  const org = analyzeOrg(acmeRepos());
  const byId = new Map(org.services.map((s) => [s.slug, s]));

  it("discovers 15 services (13 repos, the monorepo split into 3)", () => {
    expect(org.services).toHaveLength(15);
    expect(byId.has("storefront")).toBe(false);
    expect(org.warnings).toEqual([]);
  });

  it("scopes monorepo package facts to the package folder (repo-level files aside)", () => {
    const checkout = byId.get("checkout-api");
    const owners = checkout?.facts
      .filter((f) => f.kind === "owner")
      .map((f) => f.kind === "owner" && f.handle);
    expect(owners).toEqual(["@acme/payments", "@mrossi-example"]);
    for (const f of checkout?.facts ?? []) {
      // CODEOWNERS and workflow files are repo-level; everything else is the package's own.
      if (f.kind !== "owner" && f.kind !== "workflow")
        expect(f.source.path.startsWith("packages/checkout-api/")).toBe(true);
    }
  });

  it("resolves internal edges to the shared packages across ecosystems", () => {
    expect(org.edges.map((e) => `${e.from}->${e.to}`)).toEqual([
      "admin-console->api-client",
      "admin-console->ui-kit",
      "cart-widget->ui-kit",
      "checkout-api->node-common",
      "data-pipelines->pycommon",
      "inventory-service->go-platform",
      "notifications-service->node-common",
      "recommendations->pycommon",
      "shipping-service->go-platform",
      "storefront-web->api-client",
      "storefront-web->ui-kit",
    ]);
  });
});
