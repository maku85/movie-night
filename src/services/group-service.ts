import { and, count, eq, inArray } from "drizzle-orm";
import {
  groupSettings,
  groups,
  memberships,
  screeningRatings,
  screenings,
  watchlistEntries,
} from "@/lib/db/schema";
import { lockGroup, lockProfileGroups, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { newGroupCode } from "@/lib/group-code";
import { createGroupSchema } from "@/lib/validation/api";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin } from "./authorization";

/**
 * Changes the name the members see. The slug stays as it was: nothing addresses the group by it,
 * and a name that changes should not move anything else.
 */
export async function renameGroup(
  db: Database,
  actor: Actor,
  input: { name: string },
): Promise<{ name: string }> {
  await assertAdmin(db, actor);
  const name = input.name.trim();
  if (name.length === 0 || name.length > 120) {
    throw new DomainError("VALIDATION_ERROR", "The group name must be 1 to 120 characters");
  }

  return withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    const [group] = await tx
      .select({ id: groups.id, name: groups.name })
      .from(groups)
      .where(eq(groups.id, actor.groupId))
      .limit(1);
    if (!group) {
      throw new DomainError("NOT_FOUND", "Group not found");
    }
    if (group.name === name) {
      return { name };
    }
    await tx.update(groups).set({ name }).where(eq(groups.id, group.id));
    await recordAudit(tx, {
      groupId: group.id,
      actorProfileId: actor.profileId,
      action: "group.renamed",
      entityType: "group",
      entityId: group.id,
      details: { from: group.name, to: name },
    });
    return { name };
  });
}

/** How many groups one profile can create (MG-1). */
export const MAX_CREATED_GROUPS = 5;

const SLUG_ATTEMPTS = 8;

/** The country and time zone a new group starts with; left out, the database defaults. */
export type NewGroupSettings = { countryCode?: string; timezone?: string };

type CreateGroupOptions = {
  /** For tests: the source of the address codes. */
  code?: () => string;
  maxCreated?: number;
  settings?: NewGroupSettings;
};

/**
 * Creates a group for someone who already administers one (MG-1). The name is free, even when it
 * repeats another group's. The address is a random code, unique and unrelated to the name (MG-4).
 * The profile's lock makes the "at most five" count hold when two
 * creations run together.
 */
export async function createGroup(
  db: Database,
  actor: { profileId: string },
  input: { name: string },
  { code = newGroupCode, maxCreated = MAX_CREATED_GROUPS, settings = {} }: CreateGroupOptions = {},
): Promise<{ groupId: string; slug: string; name: string }> {
  const parsed = createGroupSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", "The group name must be 1 to 120 characters");
  }
  const { name } = parsed.data;

  return withTransaction(db, async (tx) => {
    await lockProfileGroups(tx, actor.profileId);

    const [administered] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.profileId, actor.profileId), eq(memberships.role, "ADMIN")))
      .limit(1);
    if (!administered) {
      throw new DomainError("FORBIDDEN", "Only an administrator of a group can create another");
    }
    const [{ total }] = await tx
      .select({ total: count() })
      .from(groups)
      .where(eq(groups.createdByProfileId, actor.profileId));
    if (total >= maxCreated) {
      throw new DomainError("GROUP_LIMIT_REACHED", "The limit of created groups was reached", {
        limit: maxCreated,
      });
    }

    for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
      const slug = code();
      // A code that is taken inserts nothing (no error, so the transaction survives).
      const [group] = await tx
        .insert(groups)
        .values({ name, slug, createdByProfileId: actor.profileId })
        .onConflictDoNothing({ target: groups.slug })
        .returning({ id: groups.id });
      if (!group) {
        continue;
      }
      await tx
        .insert(groupSettings)
        .values({ groupId: group.id, updatedBy: actor.profileId, ...settings });
      await tx
        .insert(memberships)
        .values({ groupId: group.id, profileId: actor.profileId, role: "ADMIN" });
      await recordAudit(tx, {
        groupId: group.id,
        actorProfileId: actor.profileId,
        action: "group.created",
        entityType: "group",
        entityId: group.id,
      });
      return { groupId: group.id, slug, name };
    }
    throw new DomainError("INTERNAL", "Could not find a free address for the group");
  });
}

export type GroupDeletionSummary = {
  name: string;
  members: number;
  screenings: number;
  ratings: number;
  proposals: number;
};

/** What deleting the group would take with it, for the confirmation. Admins only. */
export async function getGroupDeletionSummary(
  db: Database,
  actor: Actor,
): Promise<GroupDeletionSummary> {
  await assertAdmin(db, actor);
  const [group] = await db
    .select({ name: groups.name })
    .from(groups)
    .where(eq(groups.id, actor.groupId))
    .limit(1);
  if (!group) {
    throw new DomainError("NOT_FOUND", "Group not found");
  }
  const [members] = await db
    .select({ total: count() })
    .from(memberships)
    .where(eq(memberships.groupId, actor.groupId));
  const [screeningCount] = await db
    .select({ total: count() })
    .from(screenings)
    .where(eq(screenings.groupId, actor.groupId));
  const [ratings] = await db
    .select({ total: count() })
    .from(screeningRatings)
    .where(
      inArray(
        screeningRatings.screeningId,
        db
          .select({ id: screenings.id })
          .from(screenings)
          .where(eq(screenings.groupId, actor.groupId)),
      ),
    );
  const [proposals] = await db
    .select({ total: count() })
    .from(watchlistEntries)
    .where(eq(watchlistEntries.groupId, actor.groupId));
  return {
    name: group.name,
    members: members.total,
    screenings: screeningCount.total,
    ratings: ratings.total,
    proposals: proposals.total,
  };
}

/**
 * Deletes the group for good (MG-15, MG-16 option B): the database cascades to everything that
 * belongs to it (members, invitations, lists, screenings and their events, attendance, votes,
 * settings, services, features, audit). Profiles, movies and the availability cache are shared and
 * stay. Nothing is kept about the group, not even a trace of the deletion. The name has to be
 * typed as it is now, so a stale page or a mis-click cannot delete the wrong group.
 */
export async function deleteGroup(
  db: Database,
  actor: Actor,
  input: { confirmName: string },
): Promise<void> {
  await assertAdmin(db, actor);
  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);
    const [group] = await tx
      .select({ name: groups.name })
      .from(groups)
      .where(eq(groups.id, actor.groupId))
      .limit(1);
    if (!group) {
      throw new DomainError("NOT_FOUND", "Group not found");
    }
    if (typeof input.confirmName !== "string" || input.confirmName.trim() !== group.name) {
      throw new DomainError("VALIDATION_ERROR", "The name typed is not the name of the group");
    }
    await tx.delete(groups).where(eq(groups.id, actor.groupId));
  });
}
