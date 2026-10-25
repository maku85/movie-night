import { beforeEach, describe, expect, it, vi } from "vitest";

const next = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
  requireLandingPath: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: next.redirect, notFound: next.notFound }));
vi.mock("@/lib/auth/guards", () => ({ requireLandingPath: next.requireLandingPath }));

import LegacyPage from "@/app/(app)/[...legacy]/page";

const open = (segments: string[], search: Record<string, string | string[]> = {}) =>
  LegacyPage({
    params: Promise.resolve({ legacy: segments }),
    searchParams: Promise.resolve(search),
  } as never);

describe("addresses from before the group was in the URL (MG-7)", () => {
  beforeEach(() => {
    next.redirect.mockClear();
    next.requireLandingPath.mockReset().mockResolvedValue("/g/beta");
  });

  it.each([
    [["catalog"], {}, "/g/beta/catalog"],
    [["catalog", "swipe"], {}, "/g/beta/catalog/swipe"],
    [["admin", "members"], {}, "/g/beta/admin/members"],
    [["movies", "157336"], {}, "/g/beta/movies/157336"],
    [["watchlist"], { view: "shared" }, "/g/beta/watchlist?view=shared"],
    [["history"], { page: "2" }, "/g/beta/history?page=2"],
    [["watchlist"], { view: "member", member: "x" }, "/g/beta/watchlist?view=member&member=x"],
  ])("%j%j leads to %s", async (segments, search, target) => {
    await expect(open(segments, search)).rejects.toThrow(`redirect:${target}`);
  });

  it("sends someone who has to choose a group to the list of groups, not to a guessed one", async () => {
    next.requireLandingPath.mockResolvedValue("/groups");
    await expect(open(["admin", "settings"])).rejects.toThrow("redirect:/groups");
  });

  it("answers 404 for anything that never was a page of the group", async () => {
    await expect(open(["wp-login.php"])).rejects.toThrow("not-found");
    await expect(open(["api", "me"])).rejects.toThrow("not-found");
    expect(next.requireLandingPath).not.toHaveBeenCalled();
  });
});
