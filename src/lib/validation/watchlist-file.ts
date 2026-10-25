import { z } from "zod";

export const WATCHLIST_FILE_FORMAT = "movie-night-watchlist";
export const WATCHLIST_FILE_VERSION = 1;

/** Movies the server accepts in one import request; the client sends a longer file in batches. */
export const IMPORT_BATCH_SIZE = 20;
/** Movies in one file: more than any list a group of 8 builds, less than a file made to hurt. */
export const IMPORT_FILE_MAX_MOVIES = 500;

/** Only `tmdbId` is read back: title and year are there for whoever opens the file. */
export const watchlistFileSchema = z.object({
  format: z.literal(WATCHLIST_FILE_FORMAT),
  version: z.literal(WATCHLIST_FILE_VERSION),
  exportedAt: z.string().max(40).optional(),
  movies: z
    .array(
      z.object({
        tmdbId: z.int().positive(),
        title: z.string().max(300).optional(),
        year: z.int().nullable().optional(),
      }),
    )
    .max(IMPORT_FILE_MAX_MOVIES),
});

export type WatchlistFile = {
  format: typeof WATCHLIST_FILE_FORMAT;
  version: typeof WATCHLIST_FILE_VERSION;
  exportedAt: string;
  movies: { tmdbId: number; title: string; year: number | null }[];
};

export const importBatchSchema = z.object({
  tmdbIds: z.array(z.int().positive()).min(1).max(IMPORT_BATCH_SIZE),
});
