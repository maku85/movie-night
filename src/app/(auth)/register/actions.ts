"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { authErrorMessage, USERNAME_TAKEN_MESSAGE } from "@/lib/auth/error-messages";
import { getAuth } from "@/lib/auth/server";
import { usernameToEmail } from "@/lib/auth/username";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import { safeNextPath } from "@/lib/security/redirect";
import { type SignUpInput, signUpSchema } from "@/lib/validation/auth";
import { ensureProfile } from "@/services/access-service";
import { isUsernameTaken } from "@/services/account-service";

export async function signUpAction(input: SignUpInput, next: string | null): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  }
  const { username, name, password } = parsed.data;

  // Accounts that predate usernames have an email the provider knows, not this address: only
  // our own table can tell their name is taken. Two new sign-ups for the same name are stopped
  // by the provider, which keeps one account per address.
  if (await isUsernameTaken(getDb(), username)) {
    return { error: USERNAME_TAKEN_MESSAGE };
  }

  const email = usernameToEmail(username);
  const { data, error } = await getAuth().signUp.email({ email, name, password });
  if (error || !data?.user) {
    return { error: authErrorMessage(error ?? { status: 500 }, "sign-up") };
  }

  // Create the profile now, not on the first page: a name taken in the meantime is refused here,
  // where the person can still pick another one.
  try {
    await ensureProfile(getDb(), { authUserId: data.user.id, name, email, image: null });
  } catch (profileError) {
    if (profileError instanceof DomainError && profileError.code === "USERNAME_TAKEN") {
      await getAuth().signOut();
      return { error: USERNAME_TAKEN_MESSAGE };
    }
    throw profileError;
  }
  redirect(safeNextPath(next));
}
