import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          environment: "node",
          include: ["packages/**/*.test.ts", "apps/web/**/*.test.ts"],
          exclude: ["**/node_modules/**"],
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
