import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/lib/db/schema";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres:test@localhost:54329/movie_night_test";

export function createTestDb() {
  const pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 10 });
  return { db: drizzle({ client: pool, schema }), pool };
}
