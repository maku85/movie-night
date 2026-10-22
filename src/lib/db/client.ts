import "server-only";

import { getServerEnv } from "@/lib/env/server";
import { createDb } from "./create-db";
import type { Database } from "./types";

// Cached on globalThis so dev-mode hot reloads do not open a new pool each time.
const globalForDb = globalThis as typeof globalThis & { __movieNightDb?: Database };

export function getDb(): Database {
  if (!globalForDb.__movieNightDb) {
    globalForDb.__movieNightDb = createDb(getServerEnv().DATABASE_URL).db;
  }
  return globalForDb.__movieNightDb;
}
