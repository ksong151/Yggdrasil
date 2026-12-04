import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          environment: "node",
          include: ["packages/**/*.test.ts", "apps/web/**/*.test.ts", "apps/worker/**/*.test.ts"],
          // *.db.test.ts need Postgres: `pnpm test:db` (vitest.db.config.ts).
          exclude: ["**/node_modules/**", "**/*.db.test.ts"],
        },
      },
      {
        esbuild: { jsx: "automatic" },
        test: {
          name: "dom",
          environment: "jsdom",
          include: ["apps/web/**/*.test.tsx"],
          exclude: ["**/node_modules/**"],
        },
      },
    ],
  },
});
