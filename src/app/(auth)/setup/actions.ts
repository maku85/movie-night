"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { requireSignedIn } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { DomainError, userMessage } from "@/lib/errors";
import { safeEqual } from "@/lib/security/tokens";
import { type SetupFormInput, setupFormSchema } from "@/lib/validation/bootstrap";
import { BootstrapAlreadyCompletedError, bootstrapGroup } from "@/services/bootstrap-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export async function setupAction(input: SetupFormInput): Promise<ActionResult> {
  const { user, access } = await requireSignedIn();
  if (access.status !== "no-group") {
    redirect("/");
  }

  const parsed = setupFormSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  }

  const db = getDb();
  try {
    await consumeRateLimit(db, {
      key: `bootstrap:${access.profile.id}`,
      limit: 5,
      windowSeconds: 3600,
    });
    if (!safeEqual(parsed.data.secret, getServerEnv().BOOTSTRAP_SECRET)) {
      throw new DomainError("BOOTSTRAP_SECRET_INVALID", "Invalid bootstrap secret");
    }
    await bootstrapGroup(
      db,
      {
        authUserId: user.authUserId,
        displayName: parsed.data.displayName,
        groupName: parsed.data.groupName,
      },
      {
        settings: {
          countryCode: getServerEnv().DEFAULT_COUNTRY,
          timezone: getServerEnv().DEFAULT_TIMEZONE,
        },
      },
    );
  } catch (error) {
    if (error instanceof BootstrapAlreadyCompletedError) {
      redirect("/");
    }
    return { error: userMessage(error) };
  }
  redirect("/");
}
