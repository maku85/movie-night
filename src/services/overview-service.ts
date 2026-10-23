import { and, count, eq, gt, isNull } from "drizzle-orm";
import { groupProviders, invitations, memberships } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { type Actor, assertAdmin } from "./authorization";
import { activeScreening, type ScreeningSummary } from "./screening-queries";

export type AdminOverview = {
  memberCount: number;
  adminCount: number;
  pendingInvitations: number;
  providerCount: number;
  currentScreening: ScreeningSummary | null;
};

/** The numbers on the admin dashboard. Only what the database knows: no call to TMDB. */
export async function getAdminOverview(
  db: Database,
  actor: Actor,
  { now = new Date() }: { now?: Date } = {},
): Promise<AdminOverview> {
  await assertAdmin(db, actor);

  const [{ members }] = await db
    .select({ members: count() })
    .from(memberships)
    .where(eq(memberships.groupId, actor.groupId));
  const [{ admins }] = await db
    .select({ admins: count() })
    .from(memberships)
    .where(and(eq(memberships.groupId, actor.groupId), eq(memberships.role, "ADMIN")));
  const [{ pending }] = await db
    .select({ pending: count() })
    .from(invitations)
    .where(
      and(
        eq(invitations.groupId, actor.groupId),
        isNull(invitations.consumedAt),
        isNull(invitations.revokedAt),
        gt(invitations.expiresAt, now),
      ),
    );
  const [{ providers }] = await db
    .select({ providers: count() })
    .from(groupProviders)
    .where(eq(groupProviders.groupId, actor.groupId));

  return {
    memberCount: members,
    adminCount: admins,
    pendingInvitations: pending,
    providerCount: providers,
    currentScreening: await activeScreening(db, actor.groupId),
  };
}
