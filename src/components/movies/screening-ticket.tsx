import { CalendarClock, CalendarDays, Clapperboard, Clock } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { isUpcoming, ticketParts } from "@/lib/format";

/** The date of the evening in large type, the state and how the movie was chosen. */
export function ScreeningTicket({
  scheduledFor,
  postponed,
  chosenBy,
  timeZone,
  now,
}: {
  scheduledFor: Date | null;
  postponed: boolean;
  /** Already worded: "Estratto a sorte" or "Scelto da Anna". */
  chosenBy: string;
  timeZone: string;
  now?: Date;
}) {
  const parts = scheduledFor ? ticketParts(scheduledFor, timeZone) : null;
  const eyebrow = !scheduledFor
    ? "Serata"
    : isUpcoming(scheduledFor, now)
      ? "Prossima serata"
      : "Serata prevista";

  return (
    <section
      aria-label="La serata"
      className="bg-card-elevated shadow-raised border-border space-y-3 rounded-2xl border p-4"
    >
      <p className="text-muted-foreground text-meta font-medium tracking-wide uppercase">
        {eyebrow}
      </p>
      {parts ? (
        <div className="flex items-center gap-4">
          <div className="flex items-baseline gap-2">
            <span className="text-5xl leading-none font-semibold tabular-nums">{parts.day}</span>
            <span className="leading-tight">
              <span className="block font-medium capitalize">{parts.weekday}</span>
              <span className="text-muted-foreground block text-sm">
                {parts.month} {parts.year}
              </span>
            </span>
          </div>
          <span aria-hidden className="bg-border h-10 w-px" />
          <p className="flex items-center gap-2 text-2xl font-semibold tabular-nums">
            <Clock aria-hidden className="text-primary size-5" />
            {parts.time}
          </p>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-lg font-medium">
          <CalendarDays aria-hidden className="text-primary size-5" />
          Data da definire
        </p>
      )}
      <div className="border-border flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-3">
        {postponed ? (
          <StatusBadge tone="warning" icon={CalendarClock}>
            Posticipata
          </StatusBadge>
        ) : (
          <StatusBadge tone="info" icon={Clapperboard}>
            Selezionata
          </StatusBadge>
        )}
        <span className="text-muted-foreground text-meta">{chosenBy}</span>
      </div>
    </section>
  );
}
