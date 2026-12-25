import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";

afterEach(() => vi.unstubAllEnvs());

function start(env: Record<string, string>) {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "");
  vi.stubEnv("ALLOW_LOCAL_SERVICES", "");
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return () => register();
}

describe("register", () => {
  it("refuses to start in production with the fake services, on any host", () => {
    const run = start({ NODE_ENV: "production", NEON_AUTH_BASE_URL: "http://localhost:3990" });
    expect(run).toThrow(/NEON_AUTH_BASE_URL/);
  });

  it("lets the local environment and the tests opt out", () => {
    const run = start({
      NODE_ENV: "production",
      NEON_AUTH_BASE_URL: "http://localhost:3990",
      ALLOW_LOCAL_SERVICES: "1",
    });
    expect(run).not.toThrow(/point at this machine/);
  });

  it("does not look at the URLs in development", () => {
    const run = start({ NODE_ENV: "development", NEON_AUTH_BASE_URL: "http://localhost:3990" });
    expect(run).not.toThrow();
  });
});
