import { describe, expect, it } from "vitest";
import { LAST_GROUP_COOKIE, lastGroupCookieFor, pickLandingGroup } from "@/lib/group-landing";
import { groupApiPath, groupPath, pathInGroup } from "@/lib/group-path";
import type { GroupMembership } from "@/services/access-service";

describe("group paths", () => {
  it("puts the group in front of a page", () => {
    expect(groupPath("beta")).toBe("/g/beta");
    expect(groupPath("beta", "/")).toBe("/g/beta");
    expect(groupPath("beta", "/catalog?page=2")).toBe("/g/beta/catalog?page=2");
    expect(groupApiPath("beta", "/admin/settings")).toBe("/api/g/beta/admin/settings");
  });

  it("encodes a slug that is not plain", () => {
    expect(groupPath("a b/c")).toBe("/g/a%20b%2Fc");
  });

  it("reads the part below the group, and leaves other paths alone", () => {
    expect(pathInGroup("/g/beta", "beta")).toBe("/");
    expect(pathInGroup("/g/beta/admin/members", "beta")).toBe("/admin/members");
    expect(pathInGroup("/profile", "beta")).toBe("/profile");
    // Another group's path is not stripped: only the group of the page is known to the page.
    expect(pathInGroup("/g/betamax/catalog", "beta")).toBe("/g/betamax/catalog");
  });
});

const membership = (slug: string): GroupMembership => ({
  groupId: `id-${slug}`,
  slug,
  groupName: slug,
  membershipId: `m-${slug}`,
  role: "MEMBER",
  timeZone: "Europe/Rome",
});

describe("pickLandingGroup (MG-6)", () => {
  it("opens the only group", () => {
    expect(pickLandingGroup([membership("alpha")], undefined)?.slug).toBe("alpha");
  });

  it("opens the last group used when the person still belongs to it", () => {
    const list = [membership("alpha"), membership("beta")];
    expect(pickLandingGroup(list, "beta")?.slug).toBe("beta");
  });

  it("ignores a cookie that names a group the person is not in", () => {
    const list = [membership("alpha"), membership("beta")];
    expect(pickLandingGroup(list, "gamma")).toBeNull();
    expect(pickLandingGroup([membership("alpha")], "gamma")?.slug).toBe("alpha");
  });

  it("has nothing to open without a group, or with several and no usable cookie", () => {
    expect(pickLandingGroup([], "alpha")).toBeNull();
    expect(pickLandingGroup([membership("alpha"), membership("beta")], undefined)).toBeNull();
  });
});

describe("the last-group cookie", () => {
  it("is set when a page of a group is opened", () => {
    expect(lastGroupCookieFor("/g/beta/catalog", undefined)).toMatchObject({
      name: LAST_GROUP_COOKIE,
      value: "beta",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    expect(lastGroupCookieFor("/g/beta", "alpha")?.value).toBe("beta");
  });

  it("is left alone when it already says so, or the page is not a group's", () => {
    expect(lastGroupCookieFor("/g/beta/catalog", "beta")).toBeNull();
    expect(lastGroupCookieFor("/profile", undefined)).toBeNull();
    expect(lastGroupCookieFor("/groups", undefined)).toBeNull();
    expect(lastGroupCookieFor("/", undefined)).toBeNull();
  });

  it("never stores anything that is not a plain slug", () => {
    expect(lastGroupCookieFor("/g/Be%20ta/catalog", undefined)).toBeNull();
    expect(lastGroupCookieFor("/g/../admin", undefined)).toBeNull();
    expect(lastGroupCookieFor(`/g/${"a".repeat(121)}`, undefined)).toBeNull();
  });
});
