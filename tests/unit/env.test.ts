import { describe, expect, it } from "vitest";

import { parseServerEnv } from "@/lib/env/schema";

const valid = {
  DATABASE_URL: "postgresql://user:pass@host/db",
  TMDB_API_TOKEN: "token",
  APP_URL: "http://localhost:3000",
  BOOTSTRAP_SECRET: "b".repeat(32),
  NEON_AUTH_BASE_URL: "https://auth.example.com",
  NEON_AUTH_COOKIE_SECRET: "c".repeat(32),
};

describe("parseServerEnv", () => {
  it("accepts a complete configuration and defaults TMDB_API_BASE_URL", () => {
    const result = parseServerEnv(valid);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.env.TMDB_API_BASE_URL).toBe("https://api.themoviedb.org/3");
      expect(result.env.TMDB_LANGUAGE).toBe("it-IT");
      expect(result.env.REGISTRATION).toBe("open");
    }
  });

  it("accepts only the known registration modes", () => {
    expect(parseServerEnv({ ...valid, REGISTRATION: "invite-only" }).ok).toBe(true);
    expect(parseServerEnv({ ...valid, REGISTRATION: "closed" }).ok).toBe(false);
  });

  it("takes TMDB_LANGUAGE as language-COUNTRY only", () => {
    expect(parseServerEnv({ ...valid, TMDB_LANGUAGE: "en-US" })).toMatchObject({
      ok: true,
      env: { TMDB_LANGUAGE: "en-US" },
    });
    expect(parseServerEnv({ ...valid, TMDB_LANGUAGE: "english" }).ok).toBe(false);
  });

  it("reports every missing variable", () => {
    const result = parseServerEnv({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const names = result.issues.map((issue) => issue.split(":")[0]);
      expect(names).toEqual(
        expect.arrayContaining([
          "DATABASE_URL",
          "TMDB_API_TOKEN",
          "APP_URL",
          "BOOTSTRAP_SECRET",
          "NEON_AUTH_BASE_URL",
          "NEON_AUTH_COOKIE_SECRET",
        ]),
      );
    }
  });

  it("treats empty variables as missing", () => {
    const result = parseServerEnv({ ...valid, TMDB_API_TOKEN: "" });
    expect(result.ok).toBe(false);
  });

  it("rejects secrets that are too short", () => {
    expect(parseServerEnv({ ...valid, BOOTSTRAP_SECRET: "short" }).ok).toBe(false);
    expect(parseServerEnv({ ...valid, NEON_AUTH_COOKIE_SECRET: "short" }).ok).toBe(false);
  });

  it("rejects a DATABASE_URL that is not postgres", () => {
    expect(parseServerEnv({ ...valid, DATABASE_URL: "mongodb://host/db" }).ok).toBe(false);
  });

  it("does not leak secret values in error messages", () => {
    const result = parseServerEnv({ ...valid, BOOTSTRAP_SECRET: "short-secret" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.join("\n")).not.toContain("short-secret");
    }
  });
});
