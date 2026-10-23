import { eq } from "drizzle-orm";
import { suggestUsername, usernameFromEmail, usernameToEmail } from "@/lib/auth/username";
import { profiles } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";

export async function isUsernameTaken(db: Database, username: string): Promise<boolean> {
  const [row] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.username, username))
    .limit(1);
  return row !== undefined;
}

/**
 * The address to sign in with for a username. An account that predates usernames signs in with
 * its original email, stored on the profile; for anyone else the address follows from the name,
 * which also covers someone who registered but never opened the app (no profile yet).
 */
export async function loginEmailFor(db: Database, username: string): Promise<string> {
  const [row] = await db
    .select({ authEmail: profiles.authEmail })
    .from(profiles)
    .where(eq(profiles.username, username))
    .limit(1);
  return row?.authEmail ?? usernameToEmail(username);
}

export type BackfillRow = {
  id: string;
  displayName: string;
  username: string | null;
  /** The email the sign-in provider holds for the account. */
  email: string;
};

export type BackfillPlan = { id: string; username: string; authEmail: string };

/**
 * Gives a username and a stored sign-in address to the accounts that have none. Accounts that
 * already have a username keep it; the others get one close to their visible name, never one
 * already in use.
 */
export function planUsernameBackfill(rows: readonly BackfillRow[]): BackfillPlan[] {
  const taken = new Set(rows.flatMap((row) => (row.username ? [row.username] : [])));
  return rows
    .filter((row) => row.username === null)
    .map((row) => {
      const username = usernameFromEmail(row.email) ?? suggestUsername(row.displayName, taken);
      taken.add(username);
      return { id: row.id, username, authEmail: row.email };
    });
}
