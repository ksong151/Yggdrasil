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
  blastRadius: [{ id: "acme.storefront-web", name: "storefront-web", depth: 1, via: null }],
  ci: [
    {
      name: "Checkout API",
      path: ".github/workflows/checkout-api.yml",
      triggers: ["push"],
      jobs: ["test"],
      source: src(".github/workflows/checkout-api.yml"),
      run: {
        state: "failing",
        status: "completed",
        conclusion: "failure",
        url: "https://github.com/acme/storefront/actions/runs/9000000042",
        runNumber: 42,
        headSha: "4f2a9c1e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39",
        updatedAt: "2026-12-01T14:03:00.000Z",
      },
    },
    {
      name: ".github/workflows/release.yml",
      path: ".github/workflows/release.yml",
      triggers: ["workflow_dispatch"],
      jobs: ["publish"],
      source: src(".github/workflows/release.yml"),
      run: null,
    },
  ],
  warnings: [],
  sources: [
    src(".github/CODEOWNERS"),
    src(".github/workflows/checkout-api.yml"),
    src(".github/workflows/release.yml"),
    src("packages/checkout-api/README.md"),
    src("packages/checkout-api/docs/runbook.md"),
    src("packages/checkout-api/package.json"),
  ],
};
