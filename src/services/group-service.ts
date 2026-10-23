import { eq } from "drizzle-orm";
import { groups } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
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
