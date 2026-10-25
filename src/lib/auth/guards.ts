import "server-only";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import { LAST_GROUP_COOKIE, pickLandingGroup } from "@/lib/group-landing";
import { groupPath } from "@/lib/group-path";
import {
  type Access,
  type AuthUser,
  findCurrentSlugOfPrevious,
  hasAnyGroup,
  listMemberships,
  type Profile,
  type ResolvedMembership,
  resolveAccess,
  resolveIdentity,
  resolveMembership,
} from "@/services/access-service";
import { getAuthUser } from "./session";

const getAccess = cache(async (): Promise<{ user: AuthUser; access: Access } | null> => {
  const user = await getAuthUser();
  if (!user) {
    return null;
  }
  return { user, access: await resolveAccess(getDb(), user) };
});

const getIdentity = cache(async (): Promise<{ user: AuthUser; profile: Profile } | null> => {
  const user = await getAuthUser();
  if (!user) {
    return null;
  }
  return { user, profile: await resolveIdentity(getDb(), user) };
});

const getMembership = cache(
  async (
    slug: string,
  ): Promise<{ profile: Profile; membership: ResolvedMembership | null } | null> => {
    const identity = await getIdentity();
    if (!identity) {
      return null;
    }
    return {
      profile: identity.profile,
      membership: await resolveMembership(getDb(), identity.profile.id, slug),
    };
  },
);

/** For pages and actions about the person, not a group (the profile): the signed-in identity. */
export async function requireIdentity() {
  const identity = await getIdentity();
  if (!identity) {
    redirect("/login");
  }
  return identity;
}

/** For pages that work with or without a session: null when signed out. */
export const getCurrentAccess = getAccess;

/** For pages that work with or without a session, when only the identity matters. */
export const getCurrentIdentity = getIdentity;

/** For pages: a signed-in user, who may or may not belong to the group. */
export async function requireSignedIn() {
  const current = await getAccess();
  if (!current) {
    redirect("/login");
  }
  return current;
}

/** For API routes about the person, not a group: the signed-in identity. */
export async function requireIdentityApi() {
  const identity = await getIdentity();
  if (!identity) {
    throw new DomainError("UNAUTHENTICATED", "Authentication required");
  }
  return identity;
}

export type GroupAccess = ResolvedMembership & { profile: Profile };

/**
 * For pages of a group (`/g/[slug]/...`): signed-out users go to the login, and everyone who is
 * not a member of that group, or whose slug matches no group, gets the same 404.
 */
export async function requireGroupMember(slug: string): Promise<GroupAccess> {
  const current = await getMembership(slug);
  if (!current) {
    redirect("/login");
  }
  if (!current.membership) {
    // A link shared before addresses became codes: same group, new address.
    const moved = await findCurrentSlugOfPrevious(getDb(), current.profile.id, slug);
    if (moved) {
      redirect(groupPath(moved));
    }
    notFound();
  }
  return { ...current.membership, profile: current.profile };
}

/** For pages of a group: a member who is also an administrator of that group. */
export async function requireGroupAdmin(slug: string): Promise<GroupAccess> {
  const access = await requireGroupMember(slug);
  if (access.role !== "ADMIN") {
    redirect("/");
  }
  return access;
}

/** For API routes of a group: failures become JSON errors, 404 for a stranger or a bad slug. */
export async function requireGroupMemberApi(slug: string): Promise<GroupAccess> {
  const current = await getMembership(slug);
  if (!current) {
    throw new DomainError("UNAUTHENTICATED", "Authentication required");
  }
  if (!current.membership) {
    throw new DomainError("NOT_FOUND", "Group not found");
  }
  return { ...current.membership, profile: current.profile };
}

export async function requireGroupAdminApi(slug: string): Promise<GroupAccess> {
  const access = await requireGroupMemberApi(slug);
  if (access.role !== "ADMIN") {
    throw new DomainError("FORBIDDEN", "Administrator role required");
  }
  return access;
}

const getLanding = cache(async () => {
  const identity = await getIdentity();
  if (!identity) {
    return null;
  }
  const memberships = await listMemberships(getDb(), identity.profile.id);
  const last = (await cookies()).get(LAST_GROUP_COOKIE)?.value;
  return {
    profile: identity.profile,
    memberships,
    // Null when there are several groups and no usable cookie: the person has to choose.
    picked: pickLandingGroup(memberships, last),
  };
});

async function sendToGetAGroup(): Promise<never> {
  redirect((await hasAnyGroup(getDb())) ? "/join" : "/setup");
}

/**
 * For pages outside any group (the profile, the list of groups): the group the bar shows, chosen
 * as MG-6 says, or the first one when the person has not chosen. Someone with no group goes where
 * they can get one.
 */
export async function requireLandingGroup(): Promise<GroupAccess> {
  const current = await getLanding();
  if (!current) {
    redirect("/login");
  }
  const membership = current.picked ?? current.memberships[0];
  if (!membership) {
    return sendToGetAGroup();
  }
  return {
    ...membership,
    groupCount: current.memberships.length,
    adminGroupCount: current.memberships.filter((m) => m.role === "ADMIN").length,
    profile: current.profile,
  };
}

/** For `/`: the address to open, which is the list of groups when the person has to choose. */
export async function requireLandingPath(): Promise<string> {
  const current = await getLanding();
  if (!current) {
    redirect("/login");
  }
  if (current.memberships.length === 0) {
    return sendToGetAGroup();
  }
  return current.picked ? groupPath(current.picked.slug) : "/groups";
}

/** For pages about the person's groups (`/groups`): the identity and every group they are in. */
export async function requireGroupList() {
  const current = await getLanding();
  if (!current) {
    redirect("/login");
  }
  return { profile: current.profile, memberships: current.memberships };
}

export function actorOf(access: Pick<GroupAccess, "groupId"> & { profile: Profile }) {
  return { groupId: access.groupId, profileId: access.profile.id };
}
