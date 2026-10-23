import "server-only";

import { cache } from "react";
import type { AuthUser } from "@/services/access-service";
import { getAuth } from "./server";

/** The signed-in identity for this request, or null. */
export const getAuthUser = cache(async (): Promise<AuthUser | null> => {
  const { data } = await getAuth().getSession();
  const user = data?.user;
  if (!user) {
    return null;
  }
  return {
    authUserId: user.id,
    name: user.name ?? null,
    email: user.email,
    image: user.image ?? null,
  };
});
