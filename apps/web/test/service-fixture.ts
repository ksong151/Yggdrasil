import type { ServiceDetail } from "@catalog/shared";

const src = (path: string, line: number | null = null) => ({ repo: "storefront", path, line });

/** A realistic detail DTO for page and route tests. */
export const checkoutApi: ServiceDetail = {
  id: "acme.checkout-api",
  orgId: "acme",
  name: "checkout-api",
  description: "Checkout and payment orchestration API.",
  repo: "storefront",
  root: "packages/checkout-api",
  language: "TypeScript",
  framework: "Express",
  owners: [
    {
      handle: "@acme/payments",
      type: "team",
      confidence: "high",
      source: src(".github/CODEOWNERS", 3),
    },
    {
      handle: "@mrossi-example",
      type: "user",
      confidence: "high",
      source: src(".github/CODEOWNERS", 3),
    },
  ],
  dependencies: [
    {
      name: "@acme/node-common",
      version: "^2.0.0",
      ecosystem: "npm",
      scope: "runtime",
      internal: true,
      service: { id: "acme.node-common", name: "node-common" },
      source: src("packages/checkout-api/package.json"),
    },
    {
      name: "express",
      version: "^4.21.0",
      ecosystem: "npm",
      scope: "runtime",
      internal: false,
      service: null,
      source: src("packages/checkout-api/package.json"),
    },
  ],
  dependents: [
    {
      id: "acme.storefront-web",
      name: "storefront-web",
      dependency: "@acme/checkout-api",
      source: src("packages/web/package.json"),
    },
  ],
  docs: [
    {
      title: "Checkout API",
      path: "packages/checkout-api/README.md",
      excerpt: "Turns a cart into an order.",
      source: src("packages/checkout-api/README.md"),
    },
    {
      title: "Checkout runbook",
      path: "packages/checkout-api/docs/runbook.md",
      excerpt: "If payment authorisations fail, page payments on-call.",
      source: src("packages/checkout-api/docs/runbook.md"),
    },
  ],
  warnings: [],
  sources: [
    src(".github/CODEOWNERS"),
    src("packages/checkout-api/README.md"),
    src("packages/checkout-api/docs/runbook.md"),
    src("packages/checkout-api/package.json"),
  ],
};
