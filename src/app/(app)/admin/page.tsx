import { Activity, ClipboardList, Film, Settings2, Users } from "lucide-react";
import type { Metadata } from "next";
import { ActiveScreeningCard, AdminSectionList } from "@/components/admin/admin-overview";
import { PageHeader } from "@/components/layout/page-header";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { memberCountLabel } from "@/lib/format";
import { getAdminOverview } from "@/services/overview-service";

export const metadata: Metadata = { title: "Amministrazione" };

export default async function AdminPage() {
  const access = await requireAdmin();
  const overview = await getAdminOverview(getDb(), actorOf(access));
  return (
    <>
      <PageHeader title="Amministrazione" description="Gestisci il gruppo e la prossima serata." />
      <ActiveScreeningCard screening={overview.currentScreening} />
      <AdminSectionList
        sections={[
          {
            href: "/admin/members",
            title: "Membri",
            status: `${memberCountLabel(overview.memberCount)} · ${overview.adminCount} admin`,
            icon: Users,
          },
          {
            href: "/admin/invitations",
            title: "Inviti",
            status:
              overview.pendingInvitations === 0
                ? "Nessun invito in attesa"
                : `${overview.pendingInvitations} in attesa`,
            icon: ClipboardList,
          },
          {
            href: "/admin/providers",
            title: "Servizi streaming",
            status: `${overview.providerCount} servizi selezionati`,
            icon: Film,
          },
          {
            href: "/admin/settings",
            title: "Impostazioni",
            status: "Metodo di scelta e data abituale",
            icon: Settings2,
          },
          {
            href: "/admin/audit",
            title: "Attività",
            status: "Registro delle azioni amministrative",
            icon: Activity,
          },
        ]}
      />
    </>
  );
}
