import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { auditDetails, auditEntityLabel, auditLabel } from "@/lib/audit-actions";
import { actorOf, requireGroupAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatDateTime, WEEKDAYS } from "@/lib/format";
import { listAuditLog } from "@/services/audit-service";

export const metadata: Metadata = { title: "Attività · Amministrazione" };

const formatters = {
  dateTime: (iso: string) => formatDateTime(new Date(iso)),
  weekday: (day: number) => WEEKDAYS[day - 1] ?? String(day),
};

export default async function AdminAuditPage({ params }: PageProps<"/g/[slug]/admin/audit">) {
  const { slug } = await params;
  const access = await requireGroupAdmin(slug);
  const audit = await listAuditLog(getDb(), actorOf(access), { pageSize: 50 });
  return (
    <>
      <PageHeader
        title="Attività amministrativa"
        description="Le modifiche fatte dagli amministratori."
      />
      <AdminNav />
      {audit.items.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border p-5 text-sm">
          Nessuna attività registrata.
        </p>
      ) : (
        <ol className="divide-y rounded-xl border">
          {audit.items.map((item) => {
            const details = auditDetails(item.action, item.details, formatters);
            return (
              <li key={item.id} className="p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{auditLabel(item.action)}</strong>
                  <time className="text-muted-foreground text-sm">
                    {formatDateTime(item.createdAt)}
                  </time>
                </div>
                <p className="text-muted-foreground mt-1 text-sm">
                  {item.actorName ?? "Sistema"}
                  {item.entityType ? ` · ${auditEntityLabel(item.entityType)}` : ""}
                </p>
                {details.length > 0 && (
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    {details.map((line) => (
                      <div key={line.label} className="contents">
                        <dt className="text-muted-foreground">{line.label}</dt>
                        <dd>{line.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-muted-foreground mt-3 text-xs">
        Mostrati {audit.items.length} di {audit.total} eventi recenti.
      </p>
    </>
  );
}
