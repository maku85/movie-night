import type { GroupMembership } from "@/services/access-service";

export const LAST_GROUP_COOKIE = "mn_last_group";

/**
 * Where `/` leads (MG-6): the last group the person opened if they still belong to it, their only
 * group, or null when they have to choose. The cookie is a convenience, not a permission: it is
 * checked against the memberships on every use, so a stale or forged value is ignored.
 */
export function pickLandingGroup(
  memberships: readonly GroupMembership[],
  lastSlug: string | undefined,
): GroupMembership | null {
  const last = lastSlug ? memberships.find((m) => m.slug === lastSlug) : undefined;
  if (last) {
    return last;
  }
  return memberships.length === 1 ? memberships[0] : null;
}

const SLUG_IN_PATH = /^\/g\/([a-z0-9-]{1,120})(?:\/|$)/;
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * The cookie to set when a request opens a page of a group, or null when there is nothing to
 * change. Anyone can open any `/g/...` address, so the value is only a hint (see above).
 */
export function lastGroupCookieFor(pathname: string, current: string | undefined) {
  const slug = SLUG_IN_PATH.exec(pathname)?.[1];
  if (!slug || slug === current) {
    return null;
  }
  return {
    name: LAST_GROUP_COOKIE,
    value: slug,
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: ONE_YEAR_SECONDS,
  };
}
