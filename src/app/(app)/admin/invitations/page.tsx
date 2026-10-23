import type { Metadata } from "next";
import { AdminAction, AdminInput } from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatDateTime } from "@/lib/format";
import { listInvitations } from "@/services/invitation-service";

export const metadata: Metadata = { title: "Inviti · Amministrazione" };

export default async function AdminInvitationsPage() {
  const access = await requireAdmin();
  const invitations = await listInvitations(getDb(), actorOf(access));
  return (
    <>
      <PageHeader title="Inviti" />
      <AdminNav />
      <Card className="mb-5 p-5">
        <h2 className="mb-4 font-semibold">Crea un invito</h2>
        <AdminAction endpoint="/api/admin/invitations" label="Crea invito" success="Invito creato">
          <AdminInput
            name="expiresInDays"
            label="Scadenza in giorni (1–7)"
            type="number"
            defaultValue={7}
            required
          />
        </AdminAction>
        <p className="text-muted-foreground mt-2 text-xs">
          Il link viene mostrato una sola volta, in una finestra da cui puoi copiarlo.
        </p>
      </Card>
      <h2 className="mb-3 font-semibold">Inviti precedenti</h2>
      {invitations.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Non hai ancora creato nessun invito. Creane uno qui sopra per far entrare qualcuno nel
          gruppo.
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {invitations.map((invitation) => (
            <li key={invitation.id} className="flex flex-wrap items-center gap-3 p-4">
              <span className="min-w-40 flex-1">
                <strong>
                  {invitation.status === "PENDING"
                    ? "In attesa"
                    : invitation.status === "USED"
                      ? "Utilizzato"
                      : invitation.status === "EXPIRED"
                        ? "Scaduto"
                        : "Revocato"}
                </strong>
                <span className="text-muted-foreground block text-sm">
                  Scade {formatDateTime(invitation.expiresAt)} · creato da{" "}
                  {invitation.createdByName}
                </span>
              </span>
              {invitation.status === "PENDING" && (
                <AdminAction
                  endpoint={`/api/admin/invitations/${invitation.id}`}
                  method="DELETE"
                  confirmText="Chi ha ricevuto il link non potrà più usarlo per entrare nel gruppo."
                  success="Invito revocato"
                  variant="destructive"
                  label="Revoca"
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
