import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  time,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { movies } from "./catalog";
import { createdAt, id, updatedAt } from "./columns";
import { selectionMethod } from "./enums";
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
