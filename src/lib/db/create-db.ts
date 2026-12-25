import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import { isLocalUrl } from "@/lib/env/local-hosts";
import * as schema from "./schema";

// Short idle timeout so idle connections do not keep the Neon compute awake (decision D9).
const MAX_CONNECTIONS = 5;
const IDLE_TIMEOUT_MS = 10_000;

export const isLocalDatabaseUrl = isLocalUrl;

/** True for a Neon host. Only Neon serves the WebSocket endpoint the Neon driver needs. */
export function isNeonDatabaseUrl(value: string): boolean {
  try {
    return new URL(value).hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}

// Neon uses its serverless driver; any other Postgres (local container, self-hosted, another
// provider) uses node-postgres.
export function createDb(connectionString: string) {
  const options = {
    connectionString,
    max: MAX_CONNECTIONS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
  };
  if (isNeonDatabaseUrl(connectionString)) {
    const pool = new NeonPool(options);
    return { db: drizzleNeon({ client: pool, schema }), pool };
  }
  const pool = new PgPool(options);
  return { db: drizzlePg({ client: pool, schema }), pool };
}
