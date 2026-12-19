import type { LucideIcon } from "lucide-react";
import { CalendarClock, ChevronRight, Clapperboard } from "lucide-react";
import { GroupLink } from "@/components/layout/group-context";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ScreeningSummary } from "@/services/screening-queries";

/** The screening of the week comes first: it is the one thing admins do every week. */
export function ActiveScreeningCard({
  screening,
  timeZone,
}: {
  screening: ScreeningSummary | null;
  timeZone: string;
}) {
  return (
    <Card className="bg-card-elevated shadow-raised mb-6 gap-3 p-5">
      <h2 className="text-section">Proiezione attiva</h2>
      {screening ? (
        <>
          <div className="space-y-1.5">
            <p className="text-lg font-medium">{screening.title}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {screening.status === "POSTPONED" ? (
                <StatusBadge tone="warning" icon={CalendarClock}>
                  Posticipata
                </StatusBadge>
              ) : (
                <StatusBadge tone="info" icon={Clapperboard}>
                  Selezionata
                </StatusBadge>
              )}
              <span className="text-muted-foreground text-meta tabular-nums">
                {screening.scheduledFor
                  ? formatDateTime(screening.scheduledFor, timeZone)
                  : "Data non impostata"}
              </span>
            </div>
          </div>
          <GroupLink
            href="/admin/selections"
            className={buttonVariants({ size: "lg", className: "w-full sm:w-fit" })}
          >
            Gestisci proiezione
          </GroupLink>
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">Nessun film selezionato.</p>
          <GroupLink
            href="/admin/selections"
            className={buttonVariants({ size: "lg", className: "w-full sm:w-fit" })}
          >
            Estrai o scegli un film
          </GroupLink>
        </>
      )}
    </Card>
  );
}

export type AdminSection = {
  href: string;
  title: string;
  status: string;
  icon: LucideIcon;
  /** Nothing to report beyond the title: from 1024 px the side column already links to it. */
  static?: boolean;
};

/** The configuration areas with their state: a list on a phone, tiles from 1024 px (the side column has the plain links). */
export function AdminSectionList({ sections }: { sections: readonly AdminSection[] }) {
  return (
    <section aria-labelledby="admin-sections">
      <h2 id="admin-sections" className="text-section mb-2">
        Gestione del gruppo
      </h2>
      <div className="bg-card ring-foreground/10 divide-border divide-y overflow-hidden rounded-xl ring-1 lg:grid lg:grid-cols-2 lg:gap-3 lg:divide-y-0 lg:overflow-visible lg:rounded-none lg:bg-transparent lg:ring-0">
        {sections.map(({ href, title, status, icon: Icon, static: plain }) => (
          <GroupLink
            key={href}
            href={href}
            className={cn(
              "hover:bg-muted/50 focus-visible:ring-ring flex min-h-14 items-center gap-4 px-4 py-2 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
              "lg:bg-card lg:ring-foreground/10 lg:min-h-20 lg:rounded-xl lg:ring-1",
              plain && "lg:hidden",
            )}
          >
            <Icon aria-hidden className="text-primary size-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <strong className="block font-medium">{title}</strong>
              <span className="text-muted-foreground text-meta">{status}</span>
            </span>
            <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
          </GroupLink>
        ))}
      </div>
    </section>
  );
}
