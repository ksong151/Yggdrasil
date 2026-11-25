import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "./instrumentation";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const prod = () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("DATABASE_URL", "postgresql://catalog:pw@db:5432/catalog");
  vi.stubEnv("AUTH_SECRET", "x".repeat(44));
  vi.stubEnv("AUTH_URL", "https://catalog.example.com");
  vi.stubEnv("AUTH_DEV_MODE", "0");
};
const trapExit = () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
};

describe("instrumentation register", () => {
  it("boots with a valid production config", () => {
    prod();
    const exit = trapExit();
    expect(() => register()).not.toThrow();
    expect(exit).not.toHaveBeenCalled();
  });

  it("exits when required configuration is missing", () => {
    prod();
    vi.stubEnv("AUTH_SECRET", "");
    const exit = trapExit();
    expect(() => register()).toThrow(/Invalid configuration:[\s\S]*AUTH_SECRET/);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("exits when the dev login is enabled in production", () => {
    prod();
    vi.stubEnv("AUTH_DEV_MODE", "1");
    const exit = trapExit();
    expect(() => register()).toThrow(/not allowed when NODE_ENV=production/);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("only rethrows on the edge runtime, where process.exit doesn't exist", () => {
    prod();
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("AUTH_DEV_MODE", "1");
    const exit = trapExit();
    expect(() => register()).toThrow();
    expect(exit).not.toHaveBeenCalled();
  });
});
