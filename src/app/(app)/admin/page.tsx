import {
  ArrowRight,
  CalendarClock,
  Clapperboard,
  ClipboardList,
  Film,
  Settings2,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { getAdminOverview } from "@/services/overview-service";

export const metadata: Metadata = { title: "Amministrazione" };

export default async function AdminPage() {
  const access = await requireAdmin();
  const overview = await getAdminOverview(getDb(), actorOf(access));
  const items = [
    [
      Users,
      "Membri",
      `${overview.memberCount} membri · ${overview.adminCount} admin`,
      "/admin/members",
    ],
    [
      ClipboardList,
      "Inviti",
      `${overview.pendingInvitations} inviti in attesa`,
      "/admin/invitations",
    ],
    [
      Film,
      "Servizi streaming",
      `${overview.providerCount} servizi selezionati`,
      "/admin/providers",
    ],
    [Settings2, "Impostazioni", "Metodo di scelta e data abituale", "/admin/settings"],
  ] as const;
  return (
    <>
      <PageHeader title="Amministrazione" />
      <AdminNav />
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map(([Icon, title, description, href]) => (
          <Link href={href} key={href}>
            <Card className="hover:bg-muted/50 flex items-center gap-4 p-4 transition-colors">
              <Icon aria-hidden="true" className="text-primary size-5" />
              <span className="min-w-0 flex-1">
                <strong className="block">{title}</strong>
                <span className="text-muted-foreground text-sm">{description}</span>
              </span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </Card>
          </Link>
        ))}
      </div>
      <section className="mt-6 rounded-xl border p-4">
        <h2 className="font-semibold">Proiezione attiva</h2>
        {overview.currentScreening ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <p>{overview.currentScreening.title}</p>
            {overview.currentScreening.status === "POSTPONED" ? (
              <StatusBadge tone="warning" icon={CalendarClock}>
                Posticipata
              </StatusBadge>
            ) : (
              <StatusBadge tone="info" icon={Clapperboard}>
                Selezionata
              </StatusBadge>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground mt-2 text-sm">Nessun film selezionato.</p>
        )}
        <Link
          className="text-primary mt-3 inline-flex text-sm font-medium underline"
          href="/admin/selections"
        >
          Gestisci la proiezione
        </Link>
      </section>
    </>
  );
}
