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
    expect(screen.getByRole("link", { name: "storefront-web" }).getAttribute("href")).toBe(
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
