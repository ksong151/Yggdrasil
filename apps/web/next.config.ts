import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

// One .env at the repo root, shared by the web app, Prisma, and scripts.
try {
  process.loadEnvFile(path.join(repoRoot, ".env"));
} catch {
  // No .env file: rely on the real environment (CI, production).
}

const config: NextConfig = {
  transpilePackages: ["@catalog/shared", "@catalog/db"],
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
  // Agent context lives in the root CLAUDE.md/AGENTS.md; don't let `next dev` write another.
  agentRules: false,
  // No dev-mode badge in screenshots.
  devIndicators: false,
  // Self-contained server for the Docker image (see Dockerfile); local builds are unchanged.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
};

export default config;
