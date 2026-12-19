import { Activity, ClipboardList, Film, Settings2, ToggleRight, Users } from "lucide-react";
import type { Metadata } from "next";
import { ActiveScreeningCard, AdminSectionList } from "@/components/admin/admin-overview";
import { PageHeader } from "@/components/layout/page-header";
import { actorOf, requireGroupAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { FEATURES } from "@/lib/features";
import { memberCountLabel } from "@/lib/format";
import { getFeatureStates } from "@/services/feature-service";
import { getAdminOverview } from "@/services/overview-service";

export const metadata: Metadata = { title: "Amministrazione" };

export default async function AdminPage({ params }: PageProps<"/g/[slug]/admin">) {
  const { slug } = await params;
  const access = await requireGroupAdmin(slug);
  const db = getDb();
  const overview = await getAdminOverview(db, actorOf(access));
  const features = await getFeatureStates(db, actorOf(access));
  const activeFeatures = FEATURES.filter((feature) => features[feature].enabled).length;
  return (
    <>
      <PageHeader title="Amministrazione" description="Gestisci il gruppo e la prossima serata." />
      <ActiveScreeningCard screening={overview.currentScreening} timeZone={access.timeZone} />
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
            static: true,
          },
          {
            href: "/admin/features",
            title: "Funzioni",
            status:
              activeFeatures === 0
                ? "Nessuna funzione attiva"
                : `${activeFeatures} su ${FEATURES.length} attive`,
            icon: ToggleRight,
          },
          {
            href: "/admin/audit",
            title: "Attività",
            status: "Registro delle azioni amministrative",
            icon: Activity,
            static: true,
          },
        ]}
      />
    </>
  );
}
