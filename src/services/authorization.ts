import { and, eq } from "drizzle-orm";
import { memberships } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";

export type Actor = { groupId: string; profileId: string };

export async function assertMember(db: Database, actor: Actor): Promise<"ADMIN" | "MEMBER"> {
  const [row] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.groupId, actor.groupId), eq(memberships.profileId, actor.profileId)))
    .limit(1);
  if (!row) {
    throw new DomainError("NOT_A_MEMBER", "Not a member of the group");
  }
  return row.role;
}

export async function assertAdmin(db: Database, actor: Actor): Promise<void> {
  const role = await assertMember(db, actor);
  if (role !== "ADMIN") {
    throw new DomainError("FORBIDDEN", "Administrator role required");
  }
}
