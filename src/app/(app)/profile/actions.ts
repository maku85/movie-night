"use server";

import type { ActionResult } from "@/lib/action-result";
import { requireIdentity } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { profileUpdateSchema } from "@/lib/validation/api";
import { updateDisplayName } from "@/services/profile-service";

export async function updateDisplayNameAction(input: {
  displayName: string;
}): Promise<ActionResult> {
  const { profile } = await requireIdentity();
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  }
  await updateDisplayName(getDb(), profile.id, parsed.data.displayName);
  return undefined;
}
