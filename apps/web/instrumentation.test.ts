import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "./instrumentation";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("instrumentation register", () => {
  it("exits the Node server when the dev login is enabled in production", () => {
    vi.stubEnv("AUTH_DEV_MODE", "1");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => register()).toThrow(/not allowed when NODE_ENV=production/);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("only rethrows on the edge runtime, where process.exit doesn't exist", () => {
    vi.stubEnv("AUTH_DEV_MODE", "1");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "edge");
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => register()).toThrow(/not allowed when NODE_ENV=production/);
    expect(exit).not.toHaveBeenCalled();
  });

  it("does nothing when the dev login is off", () => {
    vi.stubEnv("AUTH_DEV_MODE", "0");
    vi.stubEnv("NODE_ENV", "production");
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    expect(() => register()).not.toThrow();
    expect(exit).not.toHaveBeenCalled();
  });
});
