import { sql } from "drizzle-orm";
import { expect } from "vitest";
import { groupSettings, groups, memberships, movies, profiles, screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { bootstrapGroup } from "@/services/bootstrap-service";

export async function resetDb(db: Database) {
  await db.execute(sql`
    TRUNCATE profiles, groups, movies RESTART IDENTITY CASCADE
  `);
}

export async function createProfile(db: Database, name = "Mario") {
  const [profile] = await db
    .insert(profiles)
    .values({ authUserId: `auth-${crypto.randomUUID()}`, displayName: name })
    .returning();
  return profile;
}

export async function createGroup(db: Database, name = "Friends") {
  const [group] = await db.insert(groups).values({ name, slug: name.toLowerCase() }).returning();
  await db.insert(groupSettings).values({ groupId: group.id });
  return group;
}

export async function addMember(
  db: Database,
  groupId: string,
  profileId: string,
  role: "ADMIN" | "MEMBER" = "MEMBER",
) {
  const [membership] = await db
    .insert(memberships)
    .values({ groupId, profileId, role })
    .returning();
  return membership;
}

let tmdbCounter = 1000;
export async function createMovie(db: Database, title = "Movie") {
  const [movie] = await db
    .insert(movies)
    .values({ tmdbId: tmdbCounter++, title, originalTitle: title })
    .returning();
  return movie;
}

export async function createScreening(
  db: Database,
  values: Partial<typeof screenings.$inferInsert> & { groupId: string; movieId: string },
) {
  const [screening] = await db
    .insert(screenings)
    .values({
      status: "SELECTED",
      selectionMethod: "WEIGHTED",
      selectionSource: "MANUAL",
      ...values,
    })
    .returning();
  return screening;
}

const POSTGRES_ERROR_NAMES = {
  "23505": "unique violation",
  "23503": "foreign key violation",
  "23514": "check violation",
} as const;

/** Asserts a query fails with the given PostgreSQL error code (Drizzle wraps the driver error). */
export async function expectPgError(
  promise: Promise<unknown>,
  code: keyof typeof POSTGRES_ERROR_NAMES,
) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  const driverError = (error as { cause?: { code?: string } } | undefined)?.cause ?? error;
  expect(
    (driverError as { code?: string } | undefined)?.code,
    `expected a ${POSTGRES_ERROR_NAMES[code]} (${code})`,
  ).toBe(code);
}

export async function setupGroup(db: Database) {
  const result = await bootstrapGroup(db, {
    authUserId: `auth-${crypto.randomUUID()}`,
    displayName: "Admin",
    groupName: "Friends",
  });
  return {
    groupId: result.groupId,
    admin: { groupId: result.groupId, profileId: result.profileId },
  };
}

export async function addMemberProfile(
  db: Database,
  groupId: string,
  role: "ADMIN" | "MEMBER" = "MEMBER",
  name = "Member",
) {
  const profile = await createProfile(db, name);
  const membership = await addMember(db, groupId, profile.id, role);
  return { profile, membership, actor: { groupId, profileId: profile.id } };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `holder` inside a transaction that stays open, then starts `racer` and checks that it
 * waits for the lock instead of deciding on stale data. Returns what `racer` finally did.
 * Without the lock, `racer` would finish early and the assertion fails.
 */
export async function raceAgainstOpenTransaction<T>(
  db: Database,
  holder: (tx: Database) => Promise<void>,
  racer: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let holderReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    holderReady = resolve;
  });

  const holding = db.transaction(async (tx) => {
    await holder(tx);
    holderReady();
    await gate;
  });
  await Promise.race([ready, holding]);

  let settled = false;
  const outcome = racer().then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  outcome.then(() => {
    settled = true;
  });

  await sleep(300);
  expect(settled, "the racing operation must wait for the open transaction").toBe(false);

  release();
  await holding;
  return outcome;
}
