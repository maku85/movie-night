import "server-only";

import { getServerEnv } from "@/lib/env/server";
import { withCatalogCache } from "./cache";
import { createTmdbClient } from "./client";
import { type Genre, type TmdbClient, TmdbError } from "./types";

const globalForTmdb = globalThis as typeof globalThis & { __movieNightTmdb?: TmdbClient };

export function getTmdbClient(): TmdbClient {
  if (!globalForTmdb.__movieNightTmdb) {
    const env = getServerEnv();
    globalForTmdb.__movieNightTmdb = withCatalogCache(
      createTmdbClient({
        token: env.TMDB_API_TOKEN,
        baseUrl: env.TMDB_API_BASE_URL,
        language: env.TMDB_LANGUAGE,
      }),
    );
  }
  return globalForTmdb.__movieNightTmdb;
}

/**
 * The genres for a filter or a form. When TMDB cannot answer the list is empty: the page still
 * works, only without the genre field.
 */
export async function loadGenresOrEmpty(): Promise<Genre[]> {
  try {
    return await getTmdbClient().getGenres();
  } catch (error) {
    if (error instanceof TmdbError) {
      return [];
    }
    throw error;
  }
}
