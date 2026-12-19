import { and, asc, eq, sql } from "drizzle-orm";
import { usernameFromEmail } from "@/lib/auth/username";
import { groupSettings, groups, memberships, profiles } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";

export type AuthUser = {
  authUserId: string;
  name: string | null;
  email: string;
  image: string | null;
};

export type Profile = typeof profiles.$inferSelect;

export type Access =
  | { status: "no-group"; profile: Profile }
  | { status: "not-member"; profile: Profile; groupId: string }
  | {
      status: "member";
      profile: Profile;
      groupId: string;
      groupName: string;
      membershipId: string;
      role: "ADMIN" | "MEMBER";
    };

export type MemberAccess = Extract<Access, { status: "member" }>;

const MAX_DISPLAY_NAME = 80;

function initialDisplayName(user: AuthUser): string {
  const name = user.name?.trim() || user.email.split("@")[0]?.trim() || "Utente";
  return name.slice(0, MAX_DISPLAY_NAME);
}

function isUsernameCollision(error: unknown): boolean {
  const driver = (error as { cause?: unknown } | null)?.cause ?? error;
  const { code, constraint } = (driver ?? {}) as { code?: string; constraint?: string };
  return code === "23505" && constraint === "profiles_username_unique";
}

async function insertProfile(db: Database, user: AuthUser, username: string | null) {
  await db
    .insert(profiles)
    .values({
      authUserId: user.authUserId,
      displayName: initialDisplayName(user),
      avatarUrl: user.image,
      username,
      authEmail: user.email,
    })
    .onConflictDoNothing({ target: profiles.authUserId });
}

/**
 * Creates the profile of an authenticated identity if it has none, and returns it. Throws
 * `USERNAME_TAKEN` when its username already belongs to another profile (an account that
 * predates usernames), which the database refuses and the sign-up check can miss only in a race.
 */
export async function ensureProfile(db: Database, user: AuthUser): Promise<Profile> {
  // Read first: the profile exists on every request but the first, and a write attempt costs a
  // round trip each time.
  const existing = await findProfile(db, user);
  if (existing) {
    return existing;
  }
  try {
    await insertProfile(db, user, usernameFromEmail(user.email));
  } catch (error) {
    if (isUsernameCollision(error)) {
      throw new DomainError("USERNAME_TAKEN", "Username already in use");
    }
    throw error;
  }
  // A concurrent first request can win the insert; the conflict is ignored and this reads its row.
  return (await findProfile(db, user)) as Profile;
}

async function findProfile(db: Database, user: AuthUser): Promise<Profile | undefined> {
  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.authUserId, user.authUserId))
    .limit(1);
  return profile;
}

/**
 * Maps the authenticated identity to an application profile (created on first sight; afterwards
 * the app owns the display name). Global: it says nothing about any group.
 */
export async function resolveIdentity(db: Database, user: AuthUser): Promise<Profile> {
  try {
    return await ensureProfile(db, user);
  } catch (error) {
    if (!(error instanceof DomainError && error.code === "USERNAME_TAKEN")) {
      throw error;
    }
    // Sign-up already refuses taken names, so this is a lost race. The account still opens
    // instead of failing every page, just without a username of its own.
    await insertProfile(db, user, null);
    return (await findProfile(db, user)) as Profile;
  }
}

export type GroupMembership = {
  groupId: string;
  slug: string;
  groupName: string;
  membershipId: string;
  role: "ADMIN" | "MEMBER";
  /** IANA time zone of the group: every date shown or entered in it uses this. */
  timeZone: string;
};

/** A membership with how many groups the person is in, which decides what the bar shows. */
export type ResolvedMembership = GroupMembership & {
  groupCount: number;
  /** In how many of those groups the person is an administrator: above 0 they can create one. */
  adminGroupCount: number;
};

/**
 * The profile's membership in the group with this slug, or null. An unknown slug and a group the
 * profile is not in give the same answer, so callers cannot tell which groups exist (MG-4).
 */
export async function resolveMembership(
  db: Database,
  profileId: string,
  slug: string,
): Promise<ResolvedMembership | null> {
  // The counts ride on the same query: the layout needs them on every page and a second round
  // trip would cost more than it saves (D9).
  const [row] = await db
    .select({
      groupId: groups.id,
      slug: groups.slug,
      groupName: groups.name,
      membershipId: memberships.id,
      role: memberships.role,
      timeZone: groupSettings.timezone,
      groupCount: sql<number>`(SELECT count(*)::int FROM memberships m WHERE m.profile_id = ${profileId})`,
      adminGroupCount: sql<number>`(SELECT count(*)::int FROM memberships m WHERE m.profile_id = ${profileId} AND m.role = 'ADMIN')`,
    })
    .from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(groupSettings, eq(groupSettings.groupId, groups.id))
    .where(and(eq(memberships.profileId, profileId), eq(groups.slug, slug)))
    .limit(1);
  return row ?? null;
}

/**
 * The current address of the profile's group that used to be at `slug` (before addresses became
 * random codes), or null. Members only: an unknown or foreign old address answers nothing, as
 * `resolveMembership` does. Delete with the legacy redirects (MG-7).
 */
export async function findCurrentSlugOfPrevious(
  db: Database,
  profileId: string,
  slug: string,
): Promise<string | null> {
  const [row] = await db
    .select({ slug: groups.slug })
    .from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .where(and(eq(memberships.profileId, profileId), eq(groups.previousSlug, slug)))
    .limit(1);
  return row?.slug ?? null;
}

/** Whether any group exists: false only before the first setup. */
export async function hasAnyGroup(db: Database): Promise<boolean> {
  const [group] = await db.select({ id: groups.id }).from(groups).limit(1);
  return Boolean(group);
}

/** Every group the profile belongs to, by name. */
export async function listMemberships(db: Database, profileId: string): Promise<GroupMembership[]> {
  return db
    .select({
      groupId: groups.id,
      slug: groups.slug,
      groupName: groups.name,
      membershipId: memberships.id,
      role: memberships.role,
      timeZone: groupSettings.timezone,
    })
    .from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .innerJoin(groupSettings, eq(groupSettings.groupId, groups.id))
    .where(eq(memberships.profileId, profileId))
    .orderBy(asc(groups.name), asc(groups.createdAt), asc(groups.id));
}

/**
 * Access relative to the first group in the database. Only `/setup` should use it, to know whether
 * any group exists yet (MG-9); group pages use `resolveMembership` with the slug from the URL.
 */
export async function resolveAccess(db: Database, user: AuthUser): Promise<Access> {
  const profile = await resolveIdentity(db, user);

  const [group] = await db
    .select({ id: groups.id, slug: groups.slug })
    .from(groups)
    .orderBy(asc(groups.createdAt), asc(groups.id))
    .limit(1);
  if (!group) {
    return { status: "no-group", profile };
  }

  const membership = await resolveMembership(db, profile.id, group.slug);
  if (!membership) {
    return { status: "not-member", profile, groupId: group.id };
  }

  return {
    status: "member",
    profile,
    groupId: membership.groupId,
    groupName: membership.groupName,
    membershipId: membership.membershipId,
    role: membership.role,
  };
}
