import { randomBytes } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { groupSettings, groups, memberships } from "@/lib/db/schema";
import { lockGroup, lockProfileGroups, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { slugify } from "@/lib/slug";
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
const SLUG_BASE_MAX = 100;

type CreateGroupOptions = {
  /** For tests: the random part added to a slug that is taken. */
  suffix?: () => string;
};

/**
 * Creates a group for someone who already administers one (MG-1). The name is free, even when it
 * repeats another group's; the slug only has to be unique, and gets a short random tail when the
 * name's own is taken (MG-4). The profile's lock makes the "at most five" count hold when two
 * creations run together.
 */
export async function createGroup(
  db: Database,
  actor: { profileId: string },
  input: { name: string },
  { suffix = () => randomBytes(3).toString("hex") }: CreateGroupOptions = {},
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
    if (total >= MAX_CREATED_GROUPS) {
      throw new DomainError("GROUP_LIMIT_REACHED", "The limit of created groups was reached", {
        limit: MAX_CREATED_GROUPS,
      });
    }

    const base = slugify(name).slice(0, SLUG_BASE_MAX).replace(/-+$/g, "") || "group";
    for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${suffix()}`;
      // A slug that is taken inserts nothing (no error, so the transaction survives).
      const [group] = await tx
        .insert(groups)
        .values({ name, slug, createdByProfileId: actor.profileId })
        .onConflictDoNothing({ target: groups.slug })
        .returning({ id: groups.id });
      if (!group) {
        continue;
      }
      await tx.insert(groupSettings).values({ groupId: group.id, updatedBy: actor.profileId });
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
