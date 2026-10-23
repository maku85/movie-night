import { existsSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { createDb } from "../src/lib/db/create-db";
import { profiles } from "../src/lib/db/schema";
import { planUsernameBackfill } from "../src/services/account-service";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// Gives a username to the accounts created before usernames existed, so they can sign in with
// it. Reads the email from the Neon Auth user table and writes only `profiles`. Without
// --apply it prints the plan and changes nothing.
async function main(url: string, apply: boolean) {
  const { db, pool } = createDb(url);
  try {
    const result = await db.execute(sql`
      SELECT p.id, p.display_name, p.username, u.email
      FROM profiles p
      JOIN neon_auth."user" u ON u.id::text = p.auth_user_id
    `);
    const rows = result.rows.map((row) => ({
      id: String(row.id),
      displayName: String(row.display_name),
      username: row.username === null ? null : String(row.username),
      email: String(row.email),
    }));
    const plan = planUsernameBackfill(rows);
    if (plan.length === 0) {
      console.log("Nothing to do: every account already has a username.");
      return;
    }
    for (const entry of plan) {
      const name = rows.find((row) => row.id === entry.id)?.displayName;
      console.log(`${name} -> ${entry.username}`);
    }
    if (!apply) {
      console.log("\nDry run. Run again with --apply to write these.");
      return;
    }
    await db.transaction(async (tx) => {
      for (const entry of plan) {
        await tx
          .update(profiles)
          .set({ username: entry.username, authEmail: entry.authEmail })
          .where(eq(profiles.id, entry.id));
      }
    });
    console.log(`\nUpdated ${plan.length} profile(s).`);
  } finally {
    await pool.end();
  }
}

main(connectionString, process.argv.includes("--apply")).catch((error) => {
  console.error(error);
  process.exit(1);
});
