"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError, userMessage } from "@/lib/errors";
import { leaveGroup } from "@/services/membership-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

/** The person leaves one of their groups (MG-13); the others are not touched. */
export async function leaveGroupAction(slug: string): Promise<ActionResult> {
  const access = await requireGroupMember(slug);
  try {
    const db = getDb();
    await consumeRateLimit(db, {
      key: `member-leave:${access.profile.id}`,
      limit: 10,
      windowSeconds: 3600,
    });
    await leaveGroup(db, { groupId: access.groupId, profileId: access.profile.id });
  } catch (error) {
    if (error instanceof DomainError && error.code === "LAST_ADMIN") {
      return {
        error:
          "Sei l'unico amministratore: nomina prima un altro amministratore, poi potrai uscire.",
      };
    }
    return { error: userMessage(error) };
  }
  // `/` leads to one of the groups that are left, to their list, or to the invitation page.
  redirect("/");
}
