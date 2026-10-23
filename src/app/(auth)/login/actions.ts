"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { authErrorMessage } from "@/lib/auth/error-messages";
import { getAuth } from "@/lib/auth/server";
import { safeNextPath } from "@/lib/security/redirect";
import { type SignInInput, signInSchema } from "@/lib/validation/auth";

export async function signInAction(input: SignInInput, next: string | null): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  }

  const { error } = await getAuth().signIn.email(parsed.data);
  if (error) {
    return { error: authErrorMessage(error, "sign-in") };
  }
  redirect(safeNextPath(next));
}
