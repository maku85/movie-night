import { eq } from "drizzle-orm";
import { profiles } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";

/** Only the fields given change; null clears one. */
export async function updateAvatar(
  db: Database,
  profileId: string,
  avatar: { avatarColor?: string | null; avatarCreature?: string | null },
): Promise<void> {
  const values = {
    ...(avatar.avatarColor !== undefined && { avatarColor: avatar.avatarColor }),
    ...(avatar.avatarCreature !== undefined && { avatarCreature: avatar.avatarCreature }),
  };
  if (Object.keys(values).length === 0) {
    return;
  }
  await db.update(profiles).set(values).where(eq(profiles.id, profileId));
}

export async function updateDisplayName(
  db: Database,
  profileId: string,
  displayName: string,
): Promise<void> {
  await db.update(profiles).set({ displayName }).where(eq(profiles.id, profileId));
}
