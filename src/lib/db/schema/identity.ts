import { sql } from "drizzle-orm";
import { check, index, pgTable, text, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { createdAt, id, timestamptz, updatedAt } from "./columns";
import { memberRole } from "./enums";

export const profiles = pgTable(
  "profiles",
  {
    id: id(),
    authUserId: text("auth_user_id").notNull().unique(),
    // The name used to sign in, lowercase and unique. Null only for an account that predates
    // usernames and has not been migrated yet.
    username: varchar("username", { length: 20 }).unique(),
    // The address the sign-in provider knows the account by: synthetic for new accounts, the
    // original email for older ones.
    authEmail: text("auth_email"),
    displayName: varchar("display_name", { length: 80 }).notNull(),
    avatarUrl: text("avatar_url"),
    // One of `AVATAR_COLORS`; null is the group colour.
    avatarColor: varchar("avatar_color", { length: 16 }),
    // A creature seed (`creatureTraits`) shown instead of the initials; null keeps the initials.
    avatarCreature: varchar("avatar_creature", { length: 12 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("profiles_username_lowercase", sql`${t.username} = lower(${t.username})`)],
);

export const groups = pgTable("groups", {
  id: id(),
  name: varchar("name", { length: 120 }).notNull(),
  // The address in the URL: a random code (`newGroupCode`), not derived from the name (MG-4).
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  // The address a group had before codes replaced name-based ones, so links already shared still
  // lead to it (members only). Null for groups created afterwards. Drop with the legacy redirects.
  previousSlug: varchar("previous_slug", { length: 120 }),
  // Who created the group (MG-1 caps how many each profile can create). Null for the first group,
  // made by the setup, and once that profile is gone.
  createdByProfileId: uuid("created_by_profile_id").references(() => profiles.id, {
    onDelete: "set null",
  }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("MEMBER"),
    joinedAt: timestamptz("joined_at").notNull().defaultNow(),
  },
  (t) => [
    unique("memberships_group_profile_unique").on(t.groupId, t.profileId),
    index("memberships_profile_idx").on(t.profileId),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    expiresAt: timestamptz("expires_at").notNull(),
    consumedAt: timestamptz("consumed_at"),
    revokedAt: timestamptz("revoked_at"),
    // Set for a recovery invitation: whoever accepts it takes over this membership's profile.
    recoversMembershipId: uuid("recovers_membership_id").references(() => memberships.id, {
      onDelete: "cascade",
    }),
    createdAt: createdAt(),
  },
  (t) => [index("invitations_group_idx").on(t.groupId)],
);
