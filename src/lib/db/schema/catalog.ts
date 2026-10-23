import {
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Genre, MovieExtras } from "@/lib/tmdb/types";
import { createdAt, id, timestamptz } from "./columns";

export const movies = pgTable("movies", {
  id: id(),
  tmdbId: integer("tmdb_id").notNull().unique(),
  title: text("title").notNull(),
  originalTitle: text("original_title").notNull(),
  overview: text("overview").notNull().default(""),
  releaseDate: date("release_date", { mode: "string" }),
  runtimeMinutes: integer("runtime_minutes"),
  posterPath: text("poster_path"),
  backdropPath: text("backdrop_path"),
  genres: jsonb("genres").$type<Genre[]>().notNull().default([]),
  // Null until the details endpoint has been read; such a row counts as needing a refresh.
  extras: jsonb("extras").$type<MovieExtras>(),
  metadataUpdatedAt: timestamptz("metadata_updated_at").notNull().defaultNow(),
  createdAt: createdAt(),
});

// One row per offer found for a movie. A missing row never proves availability or its absence:
// "checked, no offers" lives in movie_availability_checks.
export const movieAvailabilityCache = pgTable(
  "movie_availability_cache",
  {
    id: id(),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    region: char("region", { length: 2 }).notNull(),
    providerId: integer("provider_id").notNull(),
    monetizationType: text("monetization_type").notNull(),
    checkedAt: timestamptz("checked_at").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
  },
  (t) => [
    unique("movie_availability_cache_unique").on(
      t.movieId,
      t.region,
      t.providerId,
      t.monetizationType,
    ),
    index("movie_availability_cache_movie_region_idx").on(t.movieId, t.region),
  ],
);

export const movieAvailabilityChecks = pgTable(
  "movie_availability_checks",
  {
    id: id(),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    region: char("region", { length: 2 }).notNull(),
    hasOffers: boolean("has_offers").notNull(),
    checkedAt: timestamptz("checked_at").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
  },
  (t) => [unique("movie_availability_checks_unique").on(t.movieId, t.region)],
);
