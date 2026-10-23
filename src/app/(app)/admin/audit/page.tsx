import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatDateTime } from "@/lib/format";
import { listAuditLog } from "@/services/audit-service";

export const metadata: Metadata = { title: "Attività · Amministrazione" };

const labels: Record<string, string> = {
  "settings.updated": "Impostazioni aggiornate",
  "providers.updated": "Servizi aggiornati",
  "member.role_changed": "Ruolo modificato",
  "member.removed": "Membro rimosso",
  "member.joined": "Nuovo membro",
  "invitation.created": "Invito creato",
  "invitation.revoked": "Invito revocato",
  "selection.drawn": "Film estratto",
  "selection.chosen": "Film scelto",
  "screening.postponed": "Proiezione posticipata",
  "screening.watched": "Film segnato come visto",
  "screening.cancelled": "Selezione annullata",
};

export default async function AdminAuditPage() {
  const access = await requireAdmin();
  const audit = await listAuditLog(getDb(), actorOf(access), { pageSize: 50 });
  return (
    <>
      <PageHeader title="Attività amministrativa" />
      <AdminNav />
      {audit.items.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border p-5 text-sm">
          Nessuna attività registrata.
        </p>
      ) : (
        <ol className="divide-y rounded-xl border">
          {audit.items.map((item) => (
            <li key={item.id} className="p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{labels[item.action] ?? item.action}</strong>
                <time className="text-muted-foreground text-sm">
                  {formatDateTime(item.createdAt)}
                </time>
              </div>
              <p className="text-muted-foreground mt-1 text-sm">
                {item.actorName ?? "Sistema"}
                {item.entityType ? ` · ${item.entityType}` : ""}
              </p>
              {Object.keys(item.details).length > 0 && (
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer">Dettagli</summary>
                  <pre className="bg-muted mt-2 overflow-auto rounded p-2">
                    {JSON.stringify(item.details, null, 2)}
                  </pre>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="text-muted-foreground mt-3 text-xs">
        Mostrati {audit.items.length} di {audit.total} eventi recenti.
      </p>
    </>
  );
}
