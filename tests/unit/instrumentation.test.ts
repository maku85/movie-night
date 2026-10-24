import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";

afterEach(() => vi.unstubAllEnvs());

describe("register on Vercel", () => {
  it("refuses to start with the fake services of the local environment", () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NEON_AUTH_BASE_URL", "http://localhost:3990");
    expect(() => register()).toThrow(/NEON_AUTH_BASE_URL/);
  });

  it("does not look at the URLs off Vercel", () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEON_AUTH_BASE_URL", "http://localhost:3990");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => register()).not.toThrow();
  });
});
