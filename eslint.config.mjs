import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

const clock = "Analyzers must not read the clock.";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "fixtures/**", "**/next-env.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": ["error", { allow: ["warn", "error", "info"] }],
    },
  },
  {
    // Analyzers are pure (packages/analyzers/CONTRACT.md): no I/O, env, clock or randomness.
    files: ["packages/analyzers/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...["fs", "fs/promises", "child_process", "http", "https", "net", "dns", "tls", "os"],
            ...["crypto", "worker_threads"],
          ]
            .flatMap((m) => [m, `node:${m}`])
            .concat(["@prisma/client", "@catalog/db"]),
        },
      ],
      "no-restricted-globals": ["error", "fetch", "XMLHttpRequest", "performance", "crypto"],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random" },
        { object: "Date", property: "now" },
        { object: "process", property: "env" },
        { object: "process", property: "hrtime" },
        { object: "globalThis", property: "fetch" },
        { object: "globalThis", property: "crypto" },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date']", message: clock },
        { selector: "CallExpression[callee.name='Date']", message: clock },
      ],
    },
  },
);
