import { eq } from "drizzle-orm";
import { profiles } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";

export async function updateDisplayName(
  db: Database,
  profileId: string,
  displayName: string,
): Promise<void> {
  await db.update(profiles).set({ displayName }).where(eq(profiles.id, profileId));
}
