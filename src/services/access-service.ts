import { and, eq } from "drizzle-orm";
import { usernameFromEmail } from "@/lib/auth/username";
import { groups, memberships, profiles } from "@/lib/db/schema";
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
 * the app owns the display name) and works out what the user may access.
 */
export async function resolveAccess(db: Database, user: AuthUser): Promise<Access> {
  let profile: Profile;
  try {
    profile = await ensureProfile(db, user);
  } catch (error) {
    if (!(error instanceof DomainError && error.code === "USERNAME_TAKEN")) {
      throw error;
    }
    // Sign-up already refuses taken names, so this is a lost race. The account still opens
    // instead of failing every page, just without a username of its own.
    await insertProfile(db, user, null);
    profile = (await findProfile(db, user)) as Profile;
  }

  const [group] = await db.select({ id: groups.id, name: groups.name }).from(groups).limit(1);
  if (!group) {
    return { status: "no-group", profile };
  }

  const [membership] = await db
    .select({ id: memberships.id, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.groupId, group.id), eq(memberships.profileId, profile.id)))
    .limit(1);
  if (!membership) {
    return { status: "not-member", profile, groupId: group.id };
  }

  return {
    status: "member",
    profile,
    groupId: group.id,
    groupName: group.name,
    membershipId: membership.id,
    role: membership.role,
  };
}
