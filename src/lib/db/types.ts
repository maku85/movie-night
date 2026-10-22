import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "./schema";

/**
 * Driver-agnostic database handle. Production uses the Neon WebSocket driver and integration tests
 * use node-postgres; a transaction object is also a `Database`.
 */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
