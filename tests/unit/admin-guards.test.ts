import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  resolveAccess: vi.fn(),
  resolveIdentity: vi.fn(),
  resolveMembership: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: auth.redirect, notFound: auth.notFound }));
vi.mock("react", async (importOriginal) => {
  const original = await importOriginal<typeof import("react")>();
  return { ...original, cache: <T extends (...args: never[]) => unknown>(fn: T) => fn };
});
vi.mock("@/lib/auth/session", () => ({ getAuthUser: auth.getAuthUser }));
vi.mock("@/services/access-service", () => ({
  resolveAccess: auth.resolveAccess,
  resolveIdentity: auth.resolveIdentity,
  resolveMembership: auth.resolveMembership,
}));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({}) }));

import {
  requireAdmin,
  requireAdminApi,
  requireGroupAdmin,
  requireGroupAdminApi,
  requireGroupMember,
  requireGroupMemberApi,
} from "@/lib/auth/guards";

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

describe("group guards", () => {
  const membership = (role: "ADMIN" | "MEMBER") => ({
    groupId: "group-b",
    slug: "beta",
    groupName: "Beta",
    membershipId: "membership",
    role,
  });

  beforeEach(() => {
    auth.getAuthUser.mockReset().mockResolvedValue({ id: "auth-user" });
    auth.resolveIdentity.mockReset().mockResolvedValue({ id: "profile" });
    auth.resolveMembership.mockReset().mockResolvedValue(membership("MEMBER"));
    auth.redirect.mockClear();
    auth.notFound.mockClear();
  });

  it("looks the membership up by profile and slug", async () => {
    const access = await requireGroupMember("beta");
    expect(auth.resolveMembership).toHaveBeenCalledWith({}, "profile", "beta");
    expect(access).toMatchObject({
      groupId: "group-b",
      role: "MEMBER",
      profile: { id: "profile" },
    });
  });

  it("sends a signed-out visitor to the login", async () => {
    auth.getAuthUser.mockResolvedValue(null);
    await expect(requireGroupMember("beta")).rejects.toThrow("redirect:/login");
    await expect(requireGroupMemberApi("beta")).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      status: 401,
    });
  });

  it("gives a stranger and an unknown slug the same 404", async () => {
    auth.resolveMembership.mockResolvedValue(null);
    await expect(requireGroupMember("beta")).rejects.toThrow("not-found");
    await expect(requireGroupAdmin("nowhere")).rejects.toThrow("not-found");
    await expect(requireGroupMemberApi("beta")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(requireGroupAdminApi("nowhere")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("keeps a plain member out of the admin guards", async () => {
    await expect(requireGroupAdmin("beta")).rejects.toThrow("redirect:/");
    await expect(requireGroupAdminApi("beta")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  it("lets an admin of that group through", async () => {
    auth.resolveMembership.mockResolvedValue(membership("ADMIN"));
    await expect(requireGroupAdmin("beta")).resolves.toMatchObject({ role: "ADMIN" });
    await expect(requireGroupAdminApi("beta")).resolves.toMatchObject({ role: "ADMIN" });
  });
});
