import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

// Short idle timeout so idle connections do not keep the Neon compute awake (decision D9).
const MAX_CONNECTIONS = 5;
const IDLE_TIMEOUT_MS = 10_000;

export function createDb(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: MAX_CONNECTIONS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
  });
  return { db: drizzle({ client: pool, schema }), pool };
}
