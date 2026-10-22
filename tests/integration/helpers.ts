import { sql } from "drizzle-orm";
import { expect } from "vitest";
import { groupSettings, groups, memberships, movies, profiles, screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";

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
