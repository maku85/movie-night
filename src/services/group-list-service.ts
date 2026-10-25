import { and, count, eq, inArray } from "drizzle-orm";
import { memberships, movies, screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { type GroupMembership, listMemberships } from "./access-service";
import { ACTIVE_STATUSES } from "./screening-queries";

/** How many members each of these groups has, one query. */
export async function countMembers(
  db: Database,
  groupIds: readonly string[],
): Promise<Map<string, number>> {
  if (groupIds.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({ groupId: memberships.groupId, total: count() })
    .from(memberships)
    .where(inArray(memberships.groupId, [...groupIds]))
    .groupBy(memberships.groupId);
  return new Map(rows.map((row) => [row.groupId, row.total]));
}

export type GroupOverview = GroupMembership & {
  members: number;
  /** The film and date of the current screening, if the group has one. */
  next: { title: string; scheduledFor: Date | null; postponed: boolean } | null;
};

/**
 * The groups of a person with their size and what each has coming up, for the list of groups.
 * Three queries however many groups there are, read when the page opens: nothing here polls (D9).
 */
export async function listGroupOverviews(
  db: Database,
  profileId: string,
): Promise<GroupOverview[]> {
  const groupsOfProfile = await listMemberships(db, profileId);
  if (groupsOfProfile.length === 0) {
    return [];
  }
  const upcoming = await db
    .select({
      groupId: screenings.groupId,
      title: movies.title,
      scheduledFor: screenings.scheduledFor,
      status: screenings.status,
    })
    .from(screenings)
    .innerJoin(movies, eq(movies.id, screenings.movieId))
    .where(
      and(
        inArray(
          screenings.groupId,
          groupsOfProfile.map((group) => group.groupId),
        ),
        inArray(screenings.status, ACTIVE_STATUSES),
      ),
    );
  const byGroup = new Map(upcoming.map((row) => [row.groupId, row]));
  const sizes = await countMembers(
    db,
    groupsOfProfile.map((group) => group.groupId),
  );
  return groupsOfProfile.map((group) => {
    const row = byGroup.get(group.groupId);
    return {
      ...group,
      members: sizes.get(group.groupId) ?? 0,
      next: row
        ? {
            title: row.title,
            scheduledFor: row.scheduledFor,
            postponed: row.status === "POSTPONED",
          }
        : null,
    };
  });
}
