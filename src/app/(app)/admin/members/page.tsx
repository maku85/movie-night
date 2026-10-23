import type { Metadata } from "next";
import { AdminAction } from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { listMembers } from "@/services/membership-service";

export const metadata: Metadata = { title: "Membri · Amministrazione" };

export default async function AdminMembersPage() {
  const access = await requireAdmin();
  const members = await listMembers(getDb(), actorOf(access));
  return (
    <>
      <PageHeader title="Membri" />
      <AdminNav />
      <ul className="divide-y rounded-xl border">
        {members.map((member) => (
          <li key={member.membershipId} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-40 flex-1">
              <strong>
                {member.displayName}
                {member.profileId === access.profile.id ? " (tu)" : ""}
              </strong>
              <p className="text-muted-foreground text-sm">
                {member.role === "ADMIN" ? "Amministratore" : "Membro"}
              </p>
            </div>
            {member.profileId !== access.profile.id && (
              <div className="flex flex-wrap gap-2">
                <AdminAction
                  key={member.role}
                  endpoint={`/api/admin/members/${member.membershipId}`}
                  method="PATCH"
                  payload={{ role: member.role === "ADMIN" ? "MEMBER" : "ADMIN" }}
                  confirmText={`Confermi il cambio ruolo per ${member.displayName}?`}
                  label={member.role === "ADMIN" ? "Rendi membro" : "Promuovi admin"}
                />
                <AdminAction
                  endpoint={`/api/admin/members/${member.membershipId}`}
                  method="DELETE"
                  confirmText={`Rimuovere ${member.displayName} dal gruppo? Le sue proposte personali saranno eliminate.`}
                  label="Rimuovi"
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
