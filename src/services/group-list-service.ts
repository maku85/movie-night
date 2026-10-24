import { and, eq, inArray } from "drizzle-orm";
import { movies, screenings } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { type GroupMembership, listMemberships } from "./access-service";
import { ACTIVE_STATUSES } from "./screening-queries";

export type GroupOverview = GroupMembership & {
  /** The film and date of the current screening, if the group has one. */
  next: { title: string; scheduledFor: Date | null; postponed: boolean } | null;
};

/**
 * The groups of a person with what each has coming up, for the list of groups. Two queries however
 * many groups there are, read when the page opens: nothing here polls (D9).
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
  return groupsOfProfile.map((group) => {
    const row = byGroup.get(group.groupId);
    return {
      ...group,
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
