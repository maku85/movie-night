import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { createDb } from "../src/lib/db/create-db";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// Verifies the production driver (Neon WebSocket pool): connectivity, migrations applied,
// and interactive transactions with rollback. Writes nothing.
async function main(url: string) {
  const { db, pool } = createDb(url);
  const ROLLBACK = new Error("rollback");

  try {
    const info = await db.execute(sql`SELECT current_database() AS db, version() AS version`);
    console.log("connected:", info.rows[0]);

    const tables = await db.execute(
      sql`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    console.log("tables in public:", tables.rows[0]?.n);

    const migrations = await db.execute(
      sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`,
    );
    console.log("applied migrations:", migrations.rows[0]?.n);

    let insideTransaction: unknown;
    await db
      .transaction(async (tx) => {
        await tx.execute(
          sql`INSERT INTO profiles (auth_user_id, display_name) VALUES ('db-check', 'db-check')`,
        );
        const seen = await tx.execute(sql`SELECT count(*)::int AS n FROM profiles`);
        insideTransaction = seen.rows[0]?.n;
        throw ROLLBACK;
      })
      .catch((error: unknown) => {
        if (error !== ROLLBACK) throw error;
      });
    const after = await db.execute(sql`SELECT count(*)::int AS n FROM profiles`);
    console.log(
      "profiles inside transaction:",
      insideTransaction,
      "| after rollback:",
      after.rows[0]?.n,
    );
  } finally {
    await pool.end();
  }
}

main(connectionString).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
