import { and, eq, inArray } from "drizzle-orm";
import { MAX_GROUP_PROVIDERS } from "@/lib/constants";
import { groupProviders } from "@/lib/db/schema";
import { lockGroup, withTransaction } from "@/lib/db/transaction";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { type ProviderInfo, type TmdbClient, TmdbError } from "@/lib/tmdb/types";
import { recordAudit } from "./audit-service";
import { type Actor, assertAdmin } from "./authorization";

export async function listGroupProviders(db: Database, groupId: string) {
  return db
    .select({ id: groupProviders.tmdbProviderId, name: groupProviders.providerName })
    .from(groupProviders)
    .where(eq(groupProviders.groupId, groupId));
}

/**
 * Replaces the group's streaming services. Ids must exist in TMDB's catalog for the group's
 * country and names come from that catalog, never from the caller.
 */
export async function setGroupProviders(
  db: Database,
  actor: Actor,
  input: { providerIds: readonly number[] },
  catalog: readonly ProviderInfo[],
): Promise<void> {
  const requested = [...new Set(input.providerIds)];
  if (requested.length === 0) {
    throw new DomainError("VALIDATION_ERROR", "At least one provider is required");
  }
  if (requested.length > MAX_GROUP_PROVIDERS) {
    throw new DomainError("VALIDATION_ERROR", "Too many providers", { max: MAX_GROUP_PROVIDERS });
  }
  const byId = new Map(catalog.map((provider) => [provider.id, provider]));
  const unknown = requested.filter((id) => !byId.has(id));
  if (unknown.length > 0) {
    throw new DomainError("VALIDATION_ERROR", "Unknown providers", { unknownProviderIds: unknown });
  }

  await withTransaction(db, async (tx) => {
    await lockGroup(tx, actor.groupId);
    await assertAdmin(tx, actor);

    const current = await tx
      .select({ id: groupProviders.tmdbProviderId })
      .from(groupProviders)
      .where(eq(groupProviders.groupId, actor.groupId));
    const currentIds = new Set(current.map((row) => row.id));
    const requestedIds = new Set(requested);
    const removed = [...currentIds].filter((id) => !requestedIds.has(id));
    const added = requested.filter((id) => !currentIds.has(id));

    if (removed.length > 0) {
      await tx
        .delete(groupProviders)
        .where(
          and(
            eq(groupProviders.groupId, actor.groupId),
            inArray(groupProviders.tmdbProviderId, removed),
          ),
        );
    }
    if (added.length > 0) {
      await tx.insert(groupProviders).values(
        added.map((id) => ({
          groupId: actor.groupId,
          tmdbProviderId: id,
          providerName: byId.get(id)?.name ?? "",
        })),
      );
    }
    for (const id of requested.filter((id) => currentIds.has(id))) {
      await tx
        .update(groupProviders)
        .set({ providerName: byId.get(id)?.name ?? "" })
        .where(
          and(eq(groupProviders.groupId, actor.groupId), eq(groupProviders.tmdbProviderId, id)),
        );
    }

    if (added.length > 0 || removed.length > 0) {
      await recordAudit(tx, {
        groupId: actor.groupId,
        actorProfileId: actor.profileId,
        action: "providers.updated",
        entityType: "group",
        entityId: actor.groupId,
        details: { added, removed },
      });
    }
  });
}

export type ProviderDirectory = Map<number, { name: string; logoPath: string | null }>;

/**
 * Names and logos for provider ids. The group's saved names always work; logos need TMDB's
 * catalog, and without it badges simply show text.
 */
export async function loadProviderDirectory(
  client: TmdbClient,
  region: string,
  groupProviders: readonly { id: number; name: string }[],
): Promise<ProviderDirectory> {
  const directory: ProviderDirectory = new Map(
    groupProviders.map((provider) => [provider.id, { name: provider.name, logoPath: null }]),
  );
  try {
    for (const provider of await client.getAvailableProviders(region)) {
      directory.set(provider.id, { name: provider.name, logoPath: provider.logoPath });
    }
  } catch (error) {
    if (!(error instanceof TmdbError)) {
      throw error;
    }
  }
  return directory;
}
