import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, emptyJson, id } from "./columns";
import { groups, profiles } from "./identity";

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    actorProfileId: uuid("actor_profile_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    details: jsonb("details").notNull().default(emptyJson),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_group_created_idx").on(t.groupId, t.createdAt)],
);
