import { UserRound } from "lucide-react";
import type { AnnouncedMember } from "@/services/member-draw-service";

/**
 * The member drawn for the next evening. The drawn member is told to get their list ready; the
 * others are told whose list the movie will come from.
 */
export function MemberBanner({
  announced,
  viewerProfileId,
}: {
  announced: AnnouncedMember;
  viewerProfileId: string;
}) {
  const isViewer = announced.member.id === viewerProfileId;
  return (
    <aside
      aria-label="Partecipante della prossima serata"
      className="bg-card border-border mb-5 space-y-2 rounded-xl border p-4"
    >
      <p className="text-muted-foreground text-meta flex items-center gap-1.5 font-medium tracking-wide uppercase">
        <UserRound aria-hidden className="text-primary size-4" />
        Prossima serata
      </p>
      <p className="text-lg leading-snug font-semibold">
        {isViewer ? "Tocca a te!" : `Tocca a ${announced.member.name}`}
      </p>
      <p className="text-muted-foreground text-sm">
        {isViewer
          ? "Il film sarà estratto tra quelli che hai proposto: aggiungi alla tua lista quelli che vuoi vedere."
          : `Il film sarà estratto tra quelli che ${announced.member.name} ha proposto.`}
      </p>
    </aside>
  );
}
