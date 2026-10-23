import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  resolveAccess: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: auth.redirect }));
vi.mock("react", async (importOriginal) => {
  const original = await importOriginal<typeof import("react")>();
  return { ...original, cache: <T extends (...args: never[]) => unknown>(fn: T) => fn };
});
vi.mock("@/lib/auth/session", () => ({ getAuthUser: auth.getAuthUser }));
vi.mock("@/services/access-service", () => ({ resolveAccess: auth.resolveAccess }));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({}) }));

import { requireAdmin, requireAdminApi } from "@/lib/auth/guards";

describe("admin guards", () => {
  beforeEach(() => {
    auth.getAuthUser.mockReset().mockResolvedValue({ id: "auth-user" });
    auth.resolveAccess.mockReset().mockResolvedValue({
      status: "member",
      role: "MEMBER",
      groupId: "group",
      profile: { id: "profile" },
    });
    auth.redirect.mockClear();
  });

  it("redirects a MEMBER away from admin pages", async () => {
    await expect(requireAdmin()).rejects.toThrow("redirect:/");
    expect(auth.redirect).toHaveBeenCalledWith("/");
  });

  it("returns FORBIDDEN for a MEMBER calling admin APIs", async () => {
    await expect(requireAdminApi()).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
  });
});
