import type { Metadata } from "next";
import { AdminAction } from "@/components/admin/admin-controls";
import { GroupLink } from "@/components/layout/group-context";
import { PageHeader } from "@/components/layout/page-header";
import { MemberLink } from "@/components/movies/member-link";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { actorOf, requireGroupAdmin } from "@/lib/auth/guards";
import { RECOVERY_INVITATION_HOURS } from "@/lib/constants";
import { getDb } from "@/lib/db/client";
import { listMembers } from "@/services/membership-service";

export const metadata: Metadata = { title: "Membri · Amministrazione" };

export default async function AdminMembersPage({ params }: PageProps<"/g/[slug]/admin/members">) {
  const { slug } = await params;
  const access = await requireGroupAdmin(slug);
  const members = await listMembers(getDb(), actorOf(access));
  return (
    <>
      <PageHeader title="Membri" description="Chi fa parte del gruppo e con quale ruolo." />
      {members.length === 1 ? (
        <p className="text-muted-foreground mb-4 text-sm">
          Per ora ci sei solo tu.{" "}
          <GroupLink
            href="/admin/invitations"
            className="text-foreground underline underline-offset-4"
          >
            Crea un invito
          </GroupLink>{" "}
          per far entrare gli altri.
        </p>
      ) : null}
      <ul className="divide-y rounded-xl border">
        {members.map((member) => (
          <li key={member.membershipId} className="flex flex-wrap items-center gap-3 p-4">
            <MemberAvatar
              name={member.displayName}
              color={member.avatarColor}
              creature={member.avatarCreature}
            />
            <div className="min-w-40 flex-1">
              <strong>
                <MemberLink
                  profileId={member.profileId}
                  viewerProfileId={access.profile.id}
                  className="underline underline-offset-4"
                >
                  {member.displayName}
                </MemberLink>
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
                  endpoint={`/admin/members/${member.membershipId}`}
                  method="PATCH"
                  payload={{ role: member.role === "ADMIN" ? "MEMBER" : "ADMIN" }}
                  confirmText={
                    member.role === "ADMIN"
                      ? `${member.displayName} non potrà più gestire il gruppo.`
                      : `${member.displayName} potrà gestire proiezioni, membri e inviti.`
                  }
                  success="Ruolo aggiornato"
                  variant="outline"
                  label={member.role === "ADMIN" ? "Rendi membro" : "Promuovi admin"}
                />
                <AdminAction
                  endpoint={`/admin/members/${member.membershipId}/recovery`}
                  confirmText={`Crei un link valido ${RECOVERY_INVITATION_HOURS} ore per far rientrare ${member.displayName} con un nuovo account. Quando lo usa, la vecchia password non dà più accesso. Il link va dato solo a lui.`}
                  linkNotice={{
                    title: "Link di recupero creato",
                    description: `Il link viene mostrato una sola volta e vale ${RECOVERY_INVITATION_HOURS} ore: mandalo solo a ${member.displayName}. Chi lo apre prende il suo posto nel gruppo, con le sue proposte.`,
                  }}
                  variant="outline"
                  label="Recupera accesso"
                />
                <AdminAction
                  endpoint={`/admin/members/${member.membershipId}`}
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
