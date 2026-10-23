"use server";

import { redirect } from "next/navigation";
import { getAuth } from "./server";

export async function signOutAction(): Promise<void> {
  await getAuth().signOut();
  redirect("/login");
}
