import { count, desc, eq } from "drizzle-orm";
import type { AuditAction } from "@/lib/audit-actions";
import { auditLogs, profiles } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { type Actor, assertAdmin } from "./authorization";

type AuditEntry = {
  groupId: string;
  actorProfileId: string | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
};

/** Never put tokens or secrets in `details`. */
export async function recordAudit(db: Database, entry: AuditEntry): Promise<void> {
  await db.insert(auditLogs).values({
    groupId: entry.groupId,
    actorProfileId: entry.actorProfileId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    details: entry.details ?? {},
  });
}

export type AuditItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string | null;
  details: Record<string, unknown>;
  createdAt: Date;
};

export type AuditPage = {
  items: AuditItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

/** The administrative history, newest first. Admins only. */
export async function listAuditLog(
  db: Database,
  actor: Actor,
  { page = 1, pageSize = 30 }: { page?: number; pageSize?: number } = {},
): Promise<AuditPage> {
  await assertAdmin(db, actor);
  const size = Math.min(Math.max(Math.trunc(pageSize), 1), 100);
  const current = Math.max(Math.trunc(page), 1);

  const [{ total }] = await db
    .select({ total: count() })
    .from(auditLogs)
    .where(eq(auditLogs.groupId, actor.groupId));
  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      details: auditLogs.details,
      createdAt: auditLogs.createdAt,
      actorName: profiles.displayName,
    })
    .from(auditLogs)
    .leftJoin(profiles, eq(profiles.id, auditLogs.actorProfileId))
    .where(eq(auditLogs.groupId, actor.groupId))
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(size)
    .offset((current - 1) * size);

  return {
    items: rows.map((row) => ({
      ...row,
      details: (row.details ?? {}) as Record<string, unknown>,
    })),
    page: current,
    pageSize: size,
    total,
    totalPages: Math.ceil(total / size),
  };
}
