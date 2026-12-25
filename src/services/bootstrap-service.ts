import { groupSettings, groups, memberships, profiles } from "@/lib/db/schema";
import { lockBootstrap, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { newGroupCode } from "@/lib/group-code";
import { type BootstrapInput, bootstrapInputSchema } from "@/lib/validation/bootstrap";
import { recordAudit } from "./audit-service";
import type { NewGroupSettings } from "./group-service";

export class BootstrapAlreadyCompletedError extends DomainError {
  constructor() {
    super("BOOTSTRAP_COMPLETED", "The group has already been created");
    this.name = "BootstrapAlreadyCompletedError";
  }
}

export type BootstrapResult = { groupId: string; profileId: string };

/**
 * Creates the group, its default settings and the first admin. The caller must have verified the
 * bootstrap secret and the authenticated session before calling this.
 */
export async function bootstrapGroup(
  db: Database,
  input: BootstrapInput,
  { code = newGroupCode, settings = {} }: { code?: () => string; settings?: NewGroupSettings } = {},
): Promise<BootstrapResult> {
  const { authUserId, displayName, groupName } = bootstrapInputSchema.parse(input);

  return withTransaction(db, async (tx) => {
    await lockBootstrap(tx);

    const existing = await tx.select({ id: groups.id }).from(groups).limit(1);
    if (existing.length > 0) {
      throw new BootstrapAlreadyCompletedError();
    }

    const [profile] = await tx
      .insert(profiles)
      .values({ authUserId, displayName })
      // The profile exists already (it is created when the setup page opens), so the name typed in
      // the setup form has to be written here or it is lost.
      .onConflictDoUpdate({
        target: profiles.authUserId,
        set: { displayName, updatedAt: new Date() },
      })
      .returning({ id: profiles.id });

    const [group] = await tx
      .insert(groups)
      .values({ name: groupName, slug: code() })
      .returning({ id: groups.id });

    await tx
      .insert(groupSettings)
      .values({ groupId: group.id, updatedBy: profile.id, ...settings });
    await tx
      .insert(memberships)
      .values({ groupId: group.id, profileId: profile.id, role: "ADMIN" });
    await recordAudit(tx, {
      groupId: group.id,
      actorProfileId: profile.id,
      action: "group.bootstrapped",
      entityType: "group",
      entityId: group.id,
    });

    return { groupId: group.id, profileId: profile.id };
  });
}
