import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkoutApi } from "../test/service-fixture";
import { ServiceDetailView } from "./ServiceDetailView";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
afterEach(cleanup);

describe("ServiceDetailView", () => {
  it("shows a 'Who to contact' callout with every owner and its source line", () => {
    render(<ServiceDetailView service={checkoutApi} />);
    const callout = screen.getByRole("region", { name: "Who to contact" });
    expect(within(callout).getByText("@acme/payments")).toBeTruthy();
    expect(within(callout).getByText("@mrossi-example")).toBeTruthy();
    expect(within(callout).getAllByText("storefront/.github/CODEOWNERS:3")).toHaveLength(2);
  });

  it("links internal dependencies and dependents to their service pages", () => {
    render(<ServiceDetailView service={checkoutApi} />);
    expect(screen.getByRole("link", { name: "node-common" }).getAttribute("href")).toBe(
      "/services/acme.node-common",
    );
    const usedBy = screen.getByRole("region", { name: "Used by (1)" });
    expect(within(usedBy).getByRole("link", { name: "storefront-web" }).getAttribute("href")).toBe(
      "/services/acme.storefront-web",
    );
    expect(screen.queryByRole("link", { name: "express" })).toBeNull();
    expect(screen.getByText("1 external runtime, 0 dev dependencies")).toBeTruthy();
    // The manifest is cited by the internal dep, the external group, and the Sources list.
    expect(screen.getAllByText("storefront/packages/checkout-api/package.json")).toHaveLength(3);
  });

  it("lists docs with titles, excerpts and source files", () => {
    render(<ServiceDetailView service={checkoutApi} />);
    expect(screen.getByText("Checkout runbook")).toBeTruthy();
    expect(screen.getByText("If payment authorisations fail, page payments on-call.")).toBeTruthy();
    expect(
      screen.getAllByText("storefront/packages/checkout-api/docs/runbook.md").length,
    ).toBeGreaterThan(0);
  });

  it("flags low-confidence owners and says so when there is no owner", () => {
    const low = {
      ...checkoutApi,
      owners: [
        {
          handle: "sam.okafor@example.com",
          type: "email",
          confidence: "low" as const,
          source: { repo: "data-pipelines", path: "pyproject.toml", line: null },
        },
      ],
    };
    const { unmount } = render(<ServiceDetailView service={low} />);
    expect(screen.getByText(/low confidence/)).toBeTruthy();
    unmount();
    render(<ServiceDetailView service={{ ...checkoutApi, owners: [] }} />);
    expect(screen.getByText(/No owner found/)).toBeTruthy();
  });
});

describe("ServiceDetailView warnings", () => {
  it("lists files that couldn't be read, with their source", () => {
    render(
      <ServiceDetailView
        service={{
          ...checkoutApi,
          warnings: [
            {
              message: "package.json: invalid JSON: Unexpected end of JSON input",
              source: { repo: "data-pipelines", path: "package.json", line: null },
            },
          ],
        }}
      />,
    );
    const box = screen.getByRole("region", { name: "Files Catalog couldn't read (1)" });
    expect(within(box).getByText(/invalid JSON/)).toBeTruthy();
    expect(within(box).getByText("data-pipelines/package.json")).toBeTruthy();
  });

  it("shows nothing when every file was readable", () => {
    render(<ServiceDetailView service={checkoutApi} />);
    expect(screen.queryByRole("region", { name: /couldn't read/ })).toBeNull();
  });
});

describe("ServiceDetailView CI", () => {
  it("shows each workflow's latest run with a link, run number, short sha and time", () => {
    render(<ServiceDetailView service={checkoutApi} />);
    const ci = screen.getByRole("region", { name: "CI (2)" });
    expect(within(ci).getByText("Checkout API")).toBeTruthy();
    expect(within(ci).getByText("Failing")).toBeTruthy();
    expect(within(ci).getByRole("link", { name: "Run #42" }).getAttribute("href")).toBe(
      "https://github.com/acme/storefront/actions/runs/9000000042",
    );
    expect(within(ci).getByText("4f2a9c1")).toBeTruthy();
    expect(within(ci).getByText(/2026-12-01 14:03 UTC/)).toBeTruthy();
    expect(within(ci).getByText("on push · jobs: test")).toBeTruthy();
    expect(within(ci).getByText("storefront/.github/workflows/checkout-api.yml")).toBeTruthy();
  });

  it("says 'No runs synced' for a workflow without a run (fixture and seeded orgs)", () => {
    render(<ServiceDetailView service={checkoutApi} />);
    const ci = screen.getByRole("region", { name: "CI (2)" });
    expect(within(ci).getAllByText("No runs synced")).toHaveLength(1);
    expect(within(ci).getByText(".github/workflows/release.yml")).toBeTruthy();
  });

  it("names the conclusion for other outcomes and never links a missing URL", () => {
    const [first] = checkoutApi.ci;
    const cancelled = {
      ...checkoutApi,
      ci: [
        {
          ...first!,
          run: { ...first!.run!, state: "other" as const, conclusion: "cancelled", url: null },
        },
      ],
    };
    render(<ServiceDetailView service={cancelled} />);
    const ci = screen.getByRole("region", { name: "CI (1)" });
    expect(within(ci).getByText("cancelled")).toBeTruthy();
    expect(within(ci).queryByRole("link")).toBeNull();
    expect(within(ci).getByText("Run #42")).toBeTruthy();
  });

  it("says when no workflow runs for the service", () => {
    render(<ServiceDetailView service={{ ...checkoutApi, ci: [] }} />);
    const ci = screen.getByRole("region", { name: "CI (0)" });
    expect(within(ci).getByText("No GitHub Actions workflows run for this service.")).toBeTruthy();
  });
});

describe("ServiceDetailView blast radius (spec 06)", () => {
  const nodeCommon = {
    ...checkoutApi,
    id: "acme.node-common",
    name: "node-common",
    blastRadius: [
      { id: "acme.checkout-api", name: "checkout-api", depth: 1, via: null },
      {
        id: "acme.storefront-web",
        name: "storefront-web",
        depth: 2,
        via: { id: "acme.checkout-api", name: "checkout-api" },
      },
    ],
  };

  it("lists direct and indirect dependents and links the focused graph", () => {
    render(<ServiceDetailView service={nodeCommon} />);
    const box = screen.getByRole("region", { name: "Blast radius (2)" });
    expect(within(box).getByText("direct")).toBeTruthy();
    expect(within(box).getByText("2 hops via checkout-api")).toBeTruthy();
    expect(within(box).getByRole("link", { name: "storefront-web" }).getAttribute("href")).toBe(
      "/services/acme.storefront-web",
    );
    expect(
      within(box).getByRole("link", { name: "Show in dependency graph" }).getAttribute("href"),
    ).toBe("/orgs/acme/graph?focus=acme.node-common&depth=2");
  });

  it("caps the graph depth at 5", () => {
    const deep = {
      ...nodeCommon,
      blastRadius: [{ id: "acme.far", name: "far", depth: 7, via: { id: "x", name: "x" } }],
    };
    render(<ServiceDetailView service={deep} />);
    expect(
      screen.getByRole("link", { name: "Show in dependency graph" }).getAttribute("href"),
    ).toBe("/orgs/acme/graph?focus=acme.node-common&depth=5");
  });

  it("says so when nothing depends on the service", () => {
    render(<ServiceDetailView service={{ ...checkoutApi, blastRadius: [] }} />);
    const box = screen.getByRole("region", { name: "Blast radius (0)" });
    expect(
      within(box).getByText("No other service depends on this one, directly or indirectly."),
    ).toBeTruthy();
  });
});
