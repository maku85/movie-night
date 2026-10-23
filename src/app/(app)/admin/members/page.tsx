import type { Metadata } from "next";
import Link from "next/link";
import { AdminAction } from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { listMembers } from "@/services/membership-service";

export const metadata: Metadata = { title: "Membri · Amministrazione" };

export default async function AdminMembersPage() {
  const access = await requireAdmin();
  const members = await listMembers(getDb(), actorOf(access));
  return (
    <>
      <PageHeader title="Membri" description="Chi fa parte del gruppo e con quale ruolo." />
      <AdminNav />
      {members.length === 1 ? (
        <p className="text-muted-foreground mb-4 text-sm">
          Per ora ci sei solo tu.{" "}
          <Link href="/admin/invitations" className="text-foreground underline underline-offset-4">
            Crea un invito
          </Link>{" "}
          per far entrare gli altri.
        </p>
      ) : null}
      <ul className="divide-y rounded-xl border">
        {members.map((member) => (
          <li key={member.membershipId} className="flex flex-wrap items-center gap-3 p-4">
            <MemberAvatar name={member.displayName} />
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
                  confirmText={
                    member.role === "ADMIN"
                      ? `${member.displayName} non potrà più gestire il gruppo.`
                      : `${member.displayName} potrà gestire proiezioni, membri e inviti.`
                  }
                  success="Ruolo aggiornato"
                  label={member.role === "ADMIN" ? "Rendi membro" : "Promuovi admin"}
                />
                <AdminAction
                  endpoint={`/api/admin/members/${member.membershipId}`}
                  method="DELETE"
                  confirmText={`${member.displayName} esce dal gruppo e le sue proposte personali vengono eliminate.`}
                  success="Membro rimosso"
                  variant="destructive"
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
