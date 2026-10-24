import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  movies,
  profiles,
  screeningAttendance,
  screeningEvents,
  screenings,
} from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { computeStats, type GroupStats } from "@/lib/stats/compute";
import { type Actor, assertMember } from "./authorization";
import { assertFeatureEnabled, isFeatureEnabled } from "./feature-service";
import { getRatings } from "./ratings-service";
import { loadSnapshots } from "./screening-service";

const providersSchema = z.array(z.object({ id: z.number(), name: z.string() }));

/** Providers recorded in the WATCHED event; absent for screenings watched before they were. */
async function loadWatchedProviders(db: Database, screeningIds: readonly string[]) {
  const result = new Map<string, { id: number; name: string }[]>();
  if (screeningIds.length === 0) {
    return result;
  }
  const rows = await db
    .select({ screeningId: screeningEvents.screeningId, payload: screeningEvents.payload })
    .from(screeningEvents)
    .where(
      and(
        inArray(screeningEvents.screeningId, [...screeningIds]),
        eq(screeningEvents.eventType, "WATCHED"),
      ),
    );
  for (const row of rows) {
    const parsed = providersSchema.safeParse(
      (row.payload as { providers?: unknown } | null)?.providers,
    );
    if (parsed.success) {
      result.set(row.screeningId, parsed.data);
    }
  }
  return result;
}

/**
 * The group's statistics, worked out when the page is read from the watched screenings; nothing is
 * stored. Attendance and ratings add to it only while their features are on. Any member can read it.
 */
export async function getGroupStats(db: Database, actor: Actor): Promise<GroupStats> {
  await assertMember(db, actor);
  await assertFeatureEnabled(db, actor.groupId, "STATS");

  const rows = await db
    .select({
      id: screenings.id,
      runtimeMinutes: movies.runtimeMinutes,
      genres: movies.genres,
    })
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .where(and(eq(screenings.groupId, actor.groupId), eq(screenings.status, "WATCHED")))
    .orderBy(asc(screenings.watchedAt), asc(screenings.id));
  const ids = rows.map((row) => row.id);

  const [snapshots, providers] = await Promise.all([
    loadSnapshots(db, ids),
    loadWatchedProviders(db, ids),
  ]);
  const ratings = (await isFeatureEnabled(db, actor.groupId, "RATINGS"))
    ? await getRatings(db, actor, ids)
    : null;

  let attendees: { profileId: string; displayName: string }[] | null = null;
  if (await isFeatureEnabled(db, actor.groupId, "ATTENDANCE")) {
    attendees =
      ids.length === 0
        ? []
        : await db
            .select({ profileId: screeningAttendance.profileId, displayName: profiles.displayName })
            .from(screeningAttendance)
            .innerJoin(profiles, eq(profiles.id, screeningAttendance.profileId))
            .innerJoin(screenings, eq(screenings.id, screeningAttendance.screeningId))
            .where(
              and(
                inArray(screeningAttendance.screeningId, ids),
                eq(screeningAttendance.status, "YES"),
              ),
            )
            .orderBy(asc(screenings.watchedAt), asc(screenings.id));
  }

  return computeStats(
    rows.map((row) => ({
      runtimeMinutes: row.runtimeMinutes,
      genres: row.genres,
      proposers: snapshots.get(row.id) ?? [],
      providers: providers.get(row.id) ?? null,
      ratingAverage: ratings?.get(row.id)?.average ?? null,
    })),
    attendees,
  );
}
