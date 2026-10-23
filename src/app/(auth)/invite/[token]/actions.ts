"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { requireSignedIn } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError, userMessage } from "@/lib/errors";
import { acceptInvitation } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export async function acceptInviteAction(token: string): Promise<ActionResult> {
  const { access } = await requireSignedIn();
  const db = getDb();

  try {
    await consumeRateLimit(db, {
      key: `invitation-accept:${access.profile.id}`,
      limit: 10,
      windowSeconds: 600,
    });
    await acceptInvitation(db, { token, profileId: access.profile.id });
  } catch (error) {
    if (error instanceof DomainError && error.code === "ALREADY_MEMBER") {
      redirect("/");
    }
    return { error: userMessage(error) };
  }
  redirect("/");
}
