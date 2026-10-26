import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  memberships,
  movies,
  profiles,
  screeningAttendance,
  screenings,
  watchlistEntries,
} from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { computeStats, type GroupStats } from "@/lib/stats/compute";
import { computeMyListStats, type MyListStats } from "@/lib/stats/my-list";
import { type Actor, assertMember } from "./authorization";
import { assertFeatureEnabled, isFeatureEnabled } from "./feature-service";
import { getRatings } from "./ratings-service";
import { loadEventPayloads } from "./screening-queries";
import { loadSnapshots } from "./screening-service";

const providersSchema = z.array(z.object({ id: z.number(), name: z.string() }));

/** Providers recorded in the WATCHED event; absent for screenings watched before they were. */
async function loadWatchedProviders(
  db: Database,
  groupId: string,
  screeningIds: readonly string[],
) {
  const result = new Map<string, { id: number; name: string }[]>();
  if (screeningIds.length === 0) {
    return result;
  }
  const rows = await loadEventPayloads(db, groupId, screeningIds, "WATCHED");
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
    loadSnapshots(db, actor.groupId, ids),
    loadWatchedProviders(db, actor.groupId, ids),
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
                eq(screenings.groupId, actor.groupId),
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

/**
 * The numbers about one member's list in this group. A movie leaves the list once the group has
 * watched it, so it is counted apart, from the proposers frozen on each watched screening.
 * Callers decide who may see whose numbers.
 */
async function listStatsOf(db: Database, groupId: string, profileId: string): Promise<MyListStats> {
  const [listed, watched] = await Promise.all([
    db
      .select({
        movieId: movies.id,
        runtimeMinutes: movies.runtimeMinutes,
        genres: movies.genres,
      })
      .from(watchlistEntries)
      .innerJoin(movies, eq(movies.id, watchlistEntries.movieId))
      .where(and(eq(watchlistEntries.groupId, groupId), eq(watchlistEntries.profileId, profileId))),
    db
      .select({ id: screenings.id, movieId: screenings.movieId })
      .from(screenings)
      .where(and(eq(screenings.groupId, groupId), eq(screenings.status, "WATCHED"))),
  ]);
  const watchedMovies = new Set(watched.map((row) => row.movieId));
  const snapshots = await loadSnapshots(
    db,
    groupId,
    watched.map((row) => row.id),
  );
  const mine = [...snapshots.values()].filter((proposers) =>
    proposers.some((proposer) => proposer.profileId === profileId),
  ).length;
  return computeMyListStats(
    listed.filter((row) => !watchedMovies.has(row.movieId)),
    mine,
  );
}

/** The viewer's own numbers. Not tied to the statistics feature: it is only their own data. */
export async function getMyListStats(db: Database, actor: Actor): Promise<MyListStats> {
  await assertMember(db, actor);
  return listStatsOf(db, actor.groupId, actor.profileId);
}

export type MemberProfile = {
  member: {
    profileId: string;
    displayName: string;
    avatarColor: string | null;
    avatarCreature: string | null;
  };
  /** Null when proposals are anonymous and the viewer is neither that member nor an admin. */
  stats: MyListStats | null;
};

/**
 * A member's profile as the group sees it: name, avatar and the numbers of their list. The
 * numbers follow the same rule as their list (`getMemberWatchlist`): with anonymous proposals
 * only the member and admins see them. Someone outside the group is not found.
 */
export async function getMemberProfile(
  db: Database,
  actor: Actor,
  memberProfileId: string,
): Promise<MemberProfile> {
  const role = await assertMember(db, actor);
  const [member] = await db
    .select({
      profileId: profiles.id,
      displayName: profiles.displayName,
      avatarColor: profiles.avatarColor,
      avatarCreature: profiles.avatarCreature,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.profileId))
    .where(and(eq(memberships.groupId, actor.groupId), eq(memberships.profileId, memberProfileId)))
    .limit(1);
  if (!member) {
    throw new DomainError("NOT_FOUND", "Member not found");
  }
  const visible =
    memberProfileId === actor.profileId ||
    role === "ADMIN" ||
    !(await isFeatureEnabled(db, actor.groupId, "ANONYMOUS_PROPOSALS"));
  return { member, stats: visible ? await listStatsOf(db, actor.groupId, memberProfileId) : null };
}
