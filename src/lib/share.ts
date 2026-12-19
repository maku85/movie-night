import { joinNames, ticketParts } from "@/lib/format";
import type { Offer } from "@/lib/tmdb/types";

/** "Giovedì 5 marzo alle 21:00 guardiamo «Titolo» — su Netflix e Prime Video". */
export function screeningShareText({
  title,
  scheduledFor,
  providerNames,
  timeZone,
}: {
  title: string;
  scheduledFor: Date | null;
  providerNames: readonly string[];
  timeZone: string;
}): string {
  let text = `Guardiamo «${title}»`;
  if (scheduledFor) {
    const { weekday, day, month, time } = ticketParts(scheduledFor, timeZone);
    const when = `${weekday} ${day} ${month} alle ${time}`;
    text = `${when.charAt(0).toLocaleUpperCase("it-IT")}${when.slice(1)} guardiamo «${title}»`;
  }
  return providerNames.length > 0 ? `${text} — su ${joinNames(providerNames)}` : text;
}

/** The service to name in the message: the first that includes the movie in a subscription, else the first. */
export function mainProviderId(offers: readonly Offer[]): number | null {
  const included = offers.find((offer) => offer.monetizationType === "flatrate");
  return (included ?? offers[0])?.providerId ?? null;
}

/** Opens WhatsApp (app or Web) with the message ready to send; text only, it cannot carry a file. */
export function whatsappShareUrl(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
}
