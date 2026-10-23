import { sql } from "drizzle-orm";
import { index, pgTable, text, unique, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { createdAt, id, timestamptz, updatedAt } from "./columns";
import { memberRole } from "./enums";

export const profiles = pgTable("profiles", {
  id: id(),
  authUserId: text("auth_user_id").notNull().unique(),
  displayName: varchar("display_name", { length: 80 }).notNull(),
  avatarUrl: text("avatar_url"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const groups = pgTable(
  "groups",
  {
    id: id(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  () => [
    // The MVP has a single group: a unique index on a constant allows at most one row.
    uniqueIndex("groups_single_group_idx").on(sql`(true)`),
  ],
);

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
