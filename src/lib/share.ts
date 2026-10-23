import { joinNames, ticketParts } from "@/lib/format";

/** "Giovedì 5 marzo alle 21:00 guardiamo «Titolo» — su Netflix e Prime Video". */
export function screeningShareText({
  title,
  scheduledFor,
  providerNames,
}: {
  title: string;
  scheduledFor: Date | null;
  providerNames: readonly string[];
}): string {
  let text = `Guardiamo «${title}»`;
  if (scheduledFor) {
    const { weekday, day, month, time } = ticketParts(scheduledFor);
    const when = `${weekday} ${day} ${month} alle ${time}`;
    text = `${when.charAt(0).toLocaleUpperCase("it-IT")}${when.slice(1)} guardiamo «${title}»`;
  }
  return providerNames.length > 0 ? `${text} — su ${joinNames(providerNames)}` : text;
}
