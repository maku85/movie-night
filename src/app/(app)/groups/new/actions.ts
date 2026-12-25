"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { requireIdentity } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { userMessage } from "@/lib/errors";
import { groupPath } from "@/lib/group-path";
import { createGroupSchema } from "@/lib/validation/api";
import { createGroup } from "@/services/group-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export async function createGroupAction(input: { name: string }): Promise<ActionResult> {
  const { profile } = await requireIdentity();
  const parsed = createGroupSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  }

  let slug: string;
  try {
    const db = getDb();
    const env = getServerEnv();
    // MG-12: a few a day is plenty; the limit also keeps a loop from filling the database.
    await consumeRateLimit(db, {
      key: `group-create:${profile.id}`,
      limit: env.GROUPS_CREATED_PER_DAY,
      windowSeconds: 24 * 60 * 60,
    });
    ({ slug } = await createGroup(db, { profileId: profile.id }, parsed.data, {
      maxCreated: env.MAX_CREATED_GROUPS,
      settings: { countryCode: env.DEFAULT_COUNTRY, timezone: env.DEFAULT_TIMEZONE },
    }));
  } catch (error) {
    return { error: userMessage(error) };
  }
  // Without services a new group's catalog is empty, so that is where the admin starts.
  redirect(groupPath(slug, "/admin/providers"));
}
