import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  time,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { movies } from "./catalog";
import { createdAt, emptyJson, id, timestamptz, updatedAt } from "./columns";
import { attendanceStatus, groupFeature, selectionMethod } from "./enums";
import { groups, memberships, profiles } from "./identity";

export const watchlistEntries = pgTable(
  "watchlist_entries",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id").notNull(),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("watchlist_entries_unique").on(t.groupId, t.profileId, t.movieId),
    index("watchlist_entries_group_movie_idx").on(t.groupId, t.movieId),
    // Only current members can have entries, and removing a membership removes its entries.
    foreignKey({
      name: "watchlist_entries_membership_fk",
      columns: [t.groupId, t.profileId],
      foreignColumns: [memberships.groupId, memberships.profileId],
    }).onDelete("cascade"),
  ],
);

/** Movies a member swiped away in the catalog deck, so the deck does not offer them again. */
export const watchlistDismissals = pgTable(
  "watchlist_dismissals",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id").notNull(),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("watchlist_dismissals_unique").on(t.groupId, t.profileId, t.movieId),
    // Like proposals, dismissals belong to a membership and go away with it.
    foreignKey({
      name: "watchlist_dismissals_membership_fk",
      columns: [t.groupId, t.profileId],
      foreignColumns: [memberships.groupId, memberships.profileId],
    }).onDelete("cascade"),
  ],
);

export const groupProviders = pgTable(
  "group_providers",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    tmdbProviderId: integer("tmdb_provider_id").notNull(),
    providerName: text("provider_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("group_providers_unique").on(t.groupId, t.tmdbProviderId)],
);

/**
 * Who says they will come to the evening announced in `group_settings.announced_screening_at`,
 * before its movie is picked. `scheduled_for` is the date answered for: answers for another date
 * do not count. Picking the movie moves them onto the screening; they belong to the membership.
 */
export const eveningAttendance = pgTable(
  "evening_attendance",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id").notNull(),
    scheduledFor: timestamptz("scheduled_for").notNull(),
    status: attendanceStatus("status").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("evening_attendance_unique").on(t.groupId, t.profileId),
    // A member who leaves or is removed takes their answer along, as with an active screening.
    foreignKey({
      name: "evening_attendance_membership_fk",
      columns: [t.groupId, t.profileId],
      foreignColumns: [memberships.groupId, memberships.profileId],
    }).onDelete("cascade"),
  ],
);

export const groupSettings = pgTable(
  "group_settings",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .unique()
      .references(() => groups.id, { onDelete: "cascade" }),
    selectionMethod: selectionMethod("selection_method").notNull().default("WEIGHTED"),
    timezone: text("timezone").notNull().default("Europe/Rome"),
    countryCode: char("country_code", { length: 2 }).notNull().default("IT"),
    includeRentals: boolean("include_rentals").notNull().default(false),
    screeningDayOfWeek: integer("screening_day_of_week"),
    screeningTime: time("screening_time"),
    /** The date announced for the next evening before its movie is picked; cleared when it is. */
    announcedScreeningAt: timestamptz("announced_screening_at"),
    updatedBy: uuid("updated_by").references(() => profiles.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "group_settings_screening_day_range",
      sql`${t.screeningDayOfWeek} IS NULL OR ${t.screeningDayOfWeek} BETWEEN 1 AND 7`,
    ),
    check(
      "group_settings_screening_day_time_together",
      sql`(${t.screeningDayOfWeek} IS NULL) = (${t.screeningTime} IS NULL)`,
    ),
  ],
);

/** Optional features, all off until an admin turns them on. A missing row means "off". */
export const groupFeatures = pgTable(
  "group_features",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    feature: groupFeature("feature").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    // Validated by the schema of each feature in `src/lib/validation/features.ts`.
    config: jsonb("config").notNull().default(emptyJson),
    updatedBy: uuid("updated_by").references(() => profiles.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [unique("group_features_unique").on(t.groupId, t.feature)],
);
