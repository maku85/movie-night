"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { authErrorMessage } from "@/lib/auth/error-messages";
import { getAuth } from "@/lib/auth/server";
import { getDb } from "@/lib/db/client";
import { userMessage } from "@/lib/errors";
import { clientIp } from "@/lib/security/client-ip";
import { safeNextPath } from "@/lib/security/redirect";
import { type SignInInput, signInSchema } from "@/lib/validation/auth";
import { loginEmailFor } from "@/services/account-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export async function signInAction(input: SignInInput, next: string | null): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  }

  const db = getDb();
  try {
    // Per address against a crawl, per username against one account tried from many addresses.
    await consumeRateLimit(db, {
      key: `sign-in:${await clientIp()}`,
      limit: 30,
      windowSeconds: 600,
    });
    await consumeRateLimit(db, {
      key: `sign-in-user:${parsed.data.username}`,
      limit: 10,
      windowSeconds: 600,
    });
  } catch (error) {
    return { error: userMessage(error) };
  }

  const email = await loginEmailFor(db, parsed.data.username);
  const { error } = await getAuth().signIn.email({ email, password: parsed.data.password });
  if (error) {
    return { error: authErrorMessage(error, "sign-in") };
  }
  redirect(safeNextPath(next));
}
