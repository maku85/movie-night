import { auditLogs } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";

type AuditEntry = {
  groupId: string;
  actorProfileId: string | null;
  action: string;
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
