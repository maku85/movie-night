"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { authErrorMessage } from "@/lib/auth/error-messages";
import { getAuth } from "@/lib/auth/server";
import { getDb } from "@/lib/db/client";
import { safeNextPath } from "@/lib/security/redirect";
import { type SignInInput, signInSchema } from "@/lib/validation/auth";
import { loginEmailFor } from "@/services/account-service";

export async function signInAction(input: SignInInput, next: string | null): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  }

  const email = await loginEmailFor(getDb(), parsed.data.username);
  const { error } = await getAuth().signIn.email({ email, password: parsed.data.password });
  if (error) {
    return { error: authErrorMessage(error, "sign-in") };
  }
  redirect(safeNextPath(next));
}
