import { CalendarClock } from "lucide-react";
import { formatDateTime } from "@/lib/format";

/** The date announced for the next evening, before its movie is picked. */
export function ScreeningDateBanner({ date, timeZone }: { date: Date; timeZone?: string }) {
  return (
    <aside
      aria-label="Data della prossima serata"
      className="bg-card border-border mb-5 space-y-2 rounded-xl border p-4"
    >
      <p className="text-muted-foreground text-meta flex items-center gap-1.5 font-medium tracking-wide uppercase">
        <CalendarClock aria-hidden className="text-primary size-4" />
        Prossima serata
      </p>
      <p className="text-lg leading-snug font-semibold">{formatDateTime(date, timeZone)}</p>
      <p className="text-muted-foreground text-sm">Il film è ancora da decidere.</p>
    </aside>
  );
}
