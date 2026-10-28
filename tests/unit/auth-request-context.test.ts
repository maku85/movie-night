import { beforeEach, describe, expect, it, vi } from "vitest";

// A plain function, not `vi.fn()`: the test needs to see what the context does with a throw.
const store = vi.hoisted(() => ({
  fail: null as Error | null,
  written: [] as unknown[][],
  set(...args: unknown[]) {
    if (store.fail) throw store.fail;
    store.written.push(args);
  },
}));
vi.mock("server-only", () => ({}));
// Imports `next/headers` in a way only Next resolves; the context under test does not use it.
vi.mock("@neondatabase/auth/next/server", () => ({ createNeonAuth: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ set: (...args: unknown[]) => store.set(...args) }),
  headers: async () => new Headers({ cookie: "__Secure-neon-auth.session_token=t; other=x" }),
}));

import { nextRequestContext } from "@/lib/auth/server";

const RENDERING =
  "Cookies can only be modified in a Server Action or Route Handler. Read more: https://nextjs.org/docs/app/api-reference/functions/cookies#options";

beforeEach(() => {
  store.fail = null;
  store.written = [];
});

describe("Neon Auth's request context", () => {
  it("writes cookies where Next allows it (server actions, route handlers)", async () => {
    const context = await nextRequestContext();
    await context.setCookie("name", "value", { path: "/" });
    expect(store.written).toEqual([["name", "value", { path: "/" }]]);
  });

  it("skips the write instead of failing the page while a Server Component renders", async () => {
    store.fail = new Error(RENDERING);
    const context = await nextRequestContext();
    await expect(Promise.resolve(context.setCookie("name", "value", {}))).resolves.toBeUndefined();
  });

  it("still fails on any other error", async () => {
    store.fail = new Error("disk full");
    const context = await nextRequestContext();
    expect(() => context.setCookie("name", "value", {})).toThrow("disk full");
  });

  it("reads only Neon Auth's cookies", async () => {
    const context = await nextRequestContext();
    expect(await context.getCookies()).toBe("__Secure-neon-auth.session_token=t");
  });
});
