import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  resolveIdentity: vi.fn(),
  listMemberships: vi.fn(),
  hasAnyGroup: vi.fn(),
  cookie: undefined as string | undefined,
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "mn_last_group" && mocks.cookie ? { value: mocks.cookie } : undefined,
  }),
}));
vi.mock("react", async (importOriginal) => {
  const original = await importOriginal<typeof import("react")>();
  return { ...original, cache: <T extends (...args: never[]) => unknown>(fn: T) => fn };
});
vi.mock("@/lib/auth/session", () => ({ getAuthUser: mocks.getAuthUser }));
vi.mock("@/services/access-service", () => ({
  resolveAccess: vi.fn(),
  resolveIdentity: mocks.resolveIdentity,
  resolveMembership: vi.fn(),
  listMemberships: mocks.listMemberships,
  hasAnyGroup: mocks.hasAnyGroup,
}));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({}) }));

import { requireLandingGroup, requireLandingPath } from "@/lib/auth/guards";

const membership = (slug: string, role: "ADMIN" | "MEMBER" = "MEMBER") => ({
  groupId: `id-${slug}`,
  slug,
  groupName: slug,
  membershipId: `m-${slug}`,
  role,
  timeZone: "Europe/Rome",
});

describe("where / leads (MG-6)", () => {
  beforeEach(() => {
    mocks.getAuthUser.mockReset().mockResolvedValue({ authUserId: "a" });
    mocks.resolveIdentity.mockReset().mockResolvedValue({ id: "profile", displayName: "Anna" });
    mocks.listMemberships.mockReset();
    mocks.hasAnyGroup.mockReset().mockResolvedValue(true);
    mocks.cookie = undefined;
    mocks.redirect.mockClear();
  });

  it("sends a signed-out visitor to the login", async () => {
    mocks.getAuthUser.mockResolvedValue(null);
    await expect(requireLandingPath()).rejects.toThrow("redirect:/login");
  });

  it("opens the only group", async () => {
    mocks.listMemberships.mockResolvedValue([membership("alpha")]);
    await expect(requireLandingPath()).resolves.toBe("/g/alpha");
  });

  it("opens the group in the cookie when the person still belongs to it", async () => {
    mocks.listMemberships.mockResolvedValue([membership("alpha"), membership("beta")]);
    mocks.cookie = "beta";
    await expect(requireLandingPath()).resolves.toBe("/g/beta");
  });

  it("lets the person choose when there are several groups and no usable cookie", async () => {
    mocks.listMemberships.mockResolvedValue([membership("alpha"), membership("beta")]);
    await expect(requireLandingPath()).resolves.toBe("/groups");
    mocks.cookie = "gamma";
    await expect(requireLandingPath()).resolves.toBe("/groups");
  });

  it("sends someone with no group to the invitation page, or to the setup before any group exists", async () => {
    mocks.listMemberships.mockResolvedValue([]);
    await expect(requireLandingPath()).rejects.toThrow("redirect:/join");
    mocks.hasAnyGroup.mockResolvedValue(false);
    await expect(requireLandingPath()).rejects.toThrow("redirect:/setup");
  });

  it("frames the profile with the group of the cookie, or the first, and counts the groups", async () => {
    mocks.listMemberships.mockResolvedValue([membership("alpha", "ADMIN"), membership("beta")]);
    expect(await requireLandingGroup()).toMatchObject({
      slug: "alpha",
      groupCount: 2,
      adminGroupCount: 1,
    });
    mocks.cookie = "beta";
    expect(await requireLandingGroup()).toMatchObject({ slug: "beta" });
  });
});
