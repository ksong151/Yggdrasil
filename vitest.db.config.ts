// `pnpm test:db`: integration tests that need a migrated Postgres at DATABASE_URL.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "db",
    environment: "node",
    include: ["**/*.db.test.ts"],
    exclude: ["**/node_modules/**"],
    fileParallelism: false,
  },
});
