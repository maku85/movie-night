import { eq, sql } from "drizzle-orm";
import { groups } from "./schema";
import type { Database } from "./types";

export function withTransaction<T>(db: Database, fn: (tx: Database) => Promise<T>): Promise<T> {
  return db.transaction((tx) => fn(tx));
}

/** Serializes concurrent operations on a group (invitations, role changes, selections). */
export async function lockGroup(tx: Database, groupId: string): Promise<void> {
  await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for("update");
}

/**
 * Serializes what depends on how many groups a profile has made (MG-1): there is no row to lock
 * for "this profile's groups", so it takes an advisory lock keyed on the profile.
 */
export async function lockProfileGroups(tx: Database, profileId: string): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`movie-night:groups:${profileId}`}))`,
  );
}

/**
 * Takes the lock of several profiles, always in the order of their ids so that two operations that
 * need the same pair cannot wait for each other. Anything that takes both this and group locks
 * takes this first.
 */
export async function lockProfiles(tx: Database, profileIds: readonly string[]): Promise<void> {
  for (const id of [...new Set(profileIds)].sort()) {
    await lockProfileGroups(tx, id);
  }
}

/** Serializes group creation, when there is no group row to lock yet. */
export async function lockBootstrap(tx: Database): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('movie-night:bootstrap'))`);
}
