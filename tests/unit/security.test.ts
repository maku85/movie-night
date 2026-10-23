import { describe, expect, it } from "vitest";
import { isSameOrigin } from "@/lib/security/origin";
import { safeNextPath } from "@/lib/security/redirect";
import { generateToken, hashToken, safeEqual } from "@/lib/security/tokens";

describe("tokens", () => {
  it("generates long, unique, URL-safe tokens", () => {
    const tokens = new Set(Array.from({ length: 200 }, generateToken));
    expect(tokens.size).toBe(200);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });

  it("hashes deterministically without revealing the token", () => {
    const token = generateToken();
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).not.toContain(token);
    expect(hashToken(token)).not.toBe(hashToken(`${token}x`));
  });

  it("compares secrets without caring about their length", () => {
    expect(safeEqual("secret", "secret")).toBe(true);
    expect(safeEqual("secret", "secreT")).toBe(false);
    expect(safeEqual("secret", "secret-and-more")).toBe(false);
    expect(safeEqual("", "x")).toBe(false);
  });
});

describe("isSameOrigin", () => {
  const request = (origin?: string) =>
    new Request("http://localhost/api", { method: "POST", headers: origin ? { origin } : {} });

  it("accepts the app's own origin", () => {
    expect(isSameOrigin(request("https://movies.example.com"), "https://movies.example.com")).toBe(
      true,
    );
    expect(isSameOrigin(request("https://movies.example.com"), "https://movies.example.com/")).toBe(
      true,
    );
  });

  it("rejects other origins, other ports, other schemes and a missing header", () => {
    const app = "https://movies.example.com";
    expect(isSameOrigin(request("https://evil.example.com"), app)).toBe(false);
    expect(isSameOrigin(request("https://movies.example.com.evil.com"), app)).toBe(false);
    expect(isSameOrigin(request("http://movies.example.com"), app)).toBe(false);
    expect(isSameOrigin(request("https://movies.example.com:8443"), app)).toBe(false);
    expect(isSameOrigin(request(), app)).toBe(false);
    expect(isSameOrigin(request("not a url"), app)).toBe(false);
    expect(isSameOrigin(request("null"), app)).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/invite/abc")).toBe("/invite/abc");
    expect(safeNextPath("/catalog?q=dune")).toBe("/catalog?q=dune");
  });

  it("falls back for anything that could leave the site", () => {
    for (const value of [
      "https://evil.example/x",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "evil",
      "",
      null,
      undefined,
      `/${"a".repeat(600)}`,
    ]) {
      expect(safeNextPath(value)).toBe("/");
    }
    expect(safeNextPath("//evil.example", "/home")).toBe("/home");
  });
});
