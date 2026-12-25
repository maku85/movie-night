"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { requireIdentity } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { DomainError, userMessage } from "@/lib/errors";
import { groupPath } from "@/lib/group-path";
import { acceptInvitation, previewInvitation } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export async function acceptInviteAction(token: string): Promise<ActionResult> {
  const { profile } = await requireIdentity();
  const db = getDb();

  let slug: string;
  try {
    await consumeRateLimit(db, {
      key: `invitation-accept:${profile.id}`,
      limit: 10,
      windowSeconds: 600,
    });
    // The group the person lands in is the one the invitation is for, not the one `/` would open.
    ({ slug } = await previewInvitation(db, token));
  } catch (error) {
    return { error: userMessage(error) };
  }

  try {
    await acceptInvitation(
      db,
      { token, profileId: profile.id },
      { maxMembers: getServerEnv().MAX_GROUP_MEMBERS },
    );
  } catch (error) {
    if (!(error instanceof DomainError && error.code === "ALREADY_MEMBER")) {
      return { error: userMessage(error) };
    }
  }
  redirect(groupPath(slug));
}
