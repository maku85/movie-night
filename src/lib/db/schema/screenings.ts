import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { movies } from "./catalog";
import { createdAt, emptyJson, id, timestamptz, updatedAt } from "./columns";
import {
  attendanceStatus,
  screeningStatus,
  selectionMethod,
  selectionRunStatus,
  selectionSource,
} from "./enums";
import { groups, profiles } from "./identity";

export const screenings = pgTable(
  "screenings",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "restrict" }),
    status: screeningStatus("status").notNull(),
    selectionMethod: selectionMethod("selection_method").notNull(),
    selectionSource: selectionSource("selection_source").notNull(),
    selectedAt: timestamptz("selected_at").notNull().defaultNow(),
    scheduledFor: timestamptz("scheduled_for"),
    watchedAt: timestamptz("watched_at"),
    selectedBy: uuid("selected_by").references(() => profiles.id, { onDelete: "set null" }),
    originalScheduledFor: timestamptz("original_scheduled_for"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // At most one active screening per group.
    uniqueIndex("screenings_one_active_per_group_idx")
      .on(t.groupId)
      .where(sql`${t.status} IN ('SELECTED', 'POSTPONED')`),
    // A watched movie can never be watched (and therefore drawn) again in the MVP.
    uniqueIndex("screenings_movie_watched_once_idx")
      .on(t.groupId, t.movieId)
      .where(sql`${t.status} = 'WATCHED'`),
    check(
      "screenings_watched_at_matches_status",
      sql`(${t.status} = 'WATCHED') = (${t.watchedAt} IS NOT NULL)`,
    ),
    index("screenings_group_selected_at_idx").on(t.groupId, t.selectedAt),
  ],
);

export const screeningEvents = pgTable(
  "screening_events",
  {
    id: id(),
    screeningId: uuid("screening_id")
      .notNull()
      .references(() => screenings.id, { onDelete: "cascade" }),
    actorProfileId: uuid("actor_profile_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    eventType: text("event_type").notNull(),
    previousStatus: text("previous_status"),
    newStatus: text("new_status"),
    payload: jsonb("payload").notNull().default(emptyJson),
    createdAt: createdAt(),
  },
  (t) => [index("screening_events_screening_idx").on(t.screeningId, t.createdAt)],
);

export const selectionRuns = pgTable(
  "selection_runs",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    triggeredBy: uuid("triggered_by").references(() => profiles.id, { onDelete: "set null" }),
    status: selectionRunStatus("status").notNull(),
    screeningId: uuid("screening_id").references(() => screenings.id, { onDelete: "set null" }),
    reason: text("reason"),
    createdAt: createdAt(),
    finishedAt: timestamptz("finished_at"),
  },
  (t) => [index("selection_runs_group_created_idx").on(t.groupId, t.createdAt)],
);

/**
 * Who says they will come, and after the screening who actually came. The profile is the key, not
 * the membership: answers on a watched screening outlive a member who is removed.
 */
export const screeningAttendance = pgTable(
  "screening_attendance",
  {
    id: id(),
    screeningId: uuid("screening_id")
      .notNull()
      .references(() => screenings.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    status: attendanceStatus("status").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("screening_attendance_unique").on(t.screeningId, t.profileId)],
);
