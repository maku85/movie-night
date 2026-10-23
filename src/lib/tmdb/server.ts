import "server-only";

import { getServerEnv } from "@/lib/env/server";
import { withCatalogCache } from "./cache";
import { createTmdbClient } from "./client";
import type { TmdbClient } from "./types";

const globalForTmdb = globalThis as typeof globalThis & { __movieNightTmdb?: TmdbClient };

export function getTmdbClient(): TmdbClient {
  if (!globalForTmdb.__movieNightTmdb) {
    const env = getServerEnv();
    globalForTmdb.__movieNightTmdb = withCatalogCache(
      createTmdbClient({ token: env.TMDB_API_TOKEN, baseUrl: env.TMDB_API_BASE_URL }),
    );
  }
  return globalForTmdb.__movieNightTmdb;
}
