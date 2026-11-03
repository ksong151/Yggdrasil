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
  transpilePackages: ["@catalog/shared", "@catalog/analyzers", "@catalog/db"],
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
};

export default config;
