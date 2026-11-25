import { describe, expect, it } from "vitest";
import { configProblems } from "./config";

const secret = "x".repeat(44);

describe("configProblems", () => {
  it("accepts a complete production config", () => {
    expect(
      configProblems({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://catalog:pw@db:5432/catalog",
        AUTH_SECRET: secret,
        AUTH_URL: "https://catalog.example.com",
      }),
    ).toEqual([]);
  });

  it("lists every problem at once, with how to fix it", () => {
    expect(configProblems({ NODE_ENV: "production", AUTH_SECRET: "short" })).toEqual([
      "DATABASE_URL is required",
      "AUTH_SECRET must be at least 32 characters (generate one with: openssl rand -base64 32)",
      "AUTH_URL is required: the public URL people open Catalog at (e.g. https://catalog.example.com)",
    ]);
  });

  it("rejects an AUTH_URL that isn't a full URL", () => {
    expect(
      configProblems({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://db/catalog",
        AUTH_SECRET: secret,
        AUTH_URL: "catalog.example.com",
      }),
    ).toEqual(["AUTH_URL must be a full URL such as https://catalog.example.com"]);
  });

  it("rejects a non-Postgres database URL", () => {
    expect(configProblems({ DATABASE_URL: "mysql://x" })).toEqual([
      "DATABASE_URL must be a postgresql:// connection URL",
    ]);
  });

  it("doesn't require AUTH_SECRET outside production", () => {
    expect(
      configProblems({ NODE_ENV: "development", DATABASE_URL: "postgres://localhost/db" }),
    ).toEqual([]);
  });
});
