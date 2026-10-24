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
