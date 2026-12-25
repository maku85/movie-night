import { eq } from "drizzle-orm";
import { suggestUsername, usernameFromEmail, usernameToEmail } from "@/lib/auth/username";
import { profiles } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";
import { TOKEN_SHAPE } from "@/lib/security/tokens";
import { hasAnyGroup } from "./access-service";
import { previewInvitation } from "./invitation-service";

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

export type RegistrationMode = "open" | "invite-only";

/** The token of an invitation page path (`/invite/<token>`), or null for any other path. */
export function inviteTokenFromPath(path: string): string | null {
  const token = path.match(/^\/invite\/([^/?#]+)$/)?.[1] ?? null;
  return token && TOKEN_SHAPE.test(token) ? token : null;
}

/**
 * Whether a new account may be created. Invite-only installations accept it when the sign-up
 * comes from a usable invitation (`next` is its page), and before any group exists, so the first
 * admin can register and run the setup.
 */
export async function registrationAllowed(
  db: Database,
  mode: RegistrationMode,
  next: string,
): Promise<boolean> {
  if (mode === "open" || !(await hasAnyGroup(db))) {
    return true;
  }
  const token = inviteTokenFromPath(next);
  if (!token) {
    return false;
  }
  try {
    await previewInvitation(db, token);
    return true;
  } catch (error) {
    if (error instanceof DomainError) {
      return false;
    }
    throw error;
  }
}
