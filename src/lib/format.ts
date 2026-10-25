export function formatRuntime(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) {
    return null;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Italian enumeration: "a", "a e b", "a, b e c". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? "";
  }
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** The names, then the proposers an anonymous group does not name: "te", "altri 2 membri". */
export function withHiddenProposers(names: readonly string[], hidden: number): string[] {
  if (hidden === 0) {
    return [...names];
  }
  const rest =
    names.length === 0
      ? hidden === 1
        ? "un membro"
        : `${hidden} membri`
      : hidden === 1
        ? "un altro membro"
        : `altri ${hidden} membri`;
  return [...names, rest];
}

/** "Proposto da te e Anna": the viewer first, as "te", then everyone else. */
export function proposersLabel(
  proposers: readonly { profileId: string; displayName: string }[],
  viewerProfileId: string,
  hidden = 0,
): string | null {
  if (proposers.length + hidden === 0) {
    return null;
  }
  const mine = proposers.some((p) => p.profileId === viewerProfileId);
  const others = proposers.filter((p) => p.profileId !== viewerProfileId).map((p) => p.displayName);
  return `Proposto da ${joinNames(withHiddenProposers(mine ? ["te", ...others] : others, hidden))}`;
}

/** Compact proposers for a dense row: "Tu", "Tu e Marco", "Tu e altri 2", "Anna e altri 2", "2 membri". */
export function proposersSummary(
  proposers: readonly { profileId: string; displayName: string }[],
  viewerProfileId: string,
  hidden = 0,
): string | null {
  if (proposers.length + hidden === 0) {
    return null;
  }
  const mine = proposers.some((p) => p.profileId === viewerProfileId);
  const names = proposers.filter((p) => p.profileId !== viewerProfileId).map((p) => p.displayName);
  const head = mine ? "Tu" : names.shift();
  if (head === undefined) {
    return hidden === 1 ? "1 membro" : `${hidden} membri`;
  }
  const others = names.length + hidden;
  if (others === 0) {
    return head;
  }
  if (others === 1) {
    return `${head} e ${names[0] ?? "un altro"}`;
  }
  return `${head} e altri ${others}`;
}

/** `YYYY-MM-DD` to `YYYY`; null when there is no date. */
export function releaseYear(date: string | null | undefined): string | null {
  return date && /^\d{4}/.test(date) ? date.slice(0, 4) : null;
}

const GROUP_TIME_ZONE = "Europe/Rome";

/** `giovedì 5 marzo 2026, 21:00`, in the group's time zone. */
export function formatDateTime(date: Date, timeZone: string = GROUP_TIME_ZONE): string {
  return new Intl.DateTimeFormat("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

/** `giovedì 5 marzo 2026`, in the group's time zone. */
export function formatLongDate(date: Date, timeZone: string = GROUP_TIME_ZONE): string {
  return new Intl.DateTimeFormat("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(date);
}

/** `21:00`, in the group's time zone. */
export function formatTime(date: Date, timeZone: string = GROUP_TIME_ZONE): string {
  return new Intl.DateTimeFormat("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

/** `5 mar 2026`, in the group's time zone. */
export function formatDate(date: Date, timeZone: string = GROUP_TIME_ZONE): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(date);
}

/** The pieces of a screening date for the ticket on the Home page, in the group's time zone. */
export function ticketParts(date: Date, timeZone: string = GROUP_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    weekday: get("weekday"),
    day: get("day"),
    month: get("month"),
    year: get("year"),
    time: `${get("hour")}:${get("minute")}`,
  };
}

/** "Prossima serata" only while the date is still ahead. */
export function isUpcoming(scheduledFor: Date, now: Date = new Date()): boolean {
  return scheduledFor.getTime() >= now.getTime();
}

/** `marzo 2026`, the heading of a month in the history timeline. */
export function formatMonth(date: Date, timeZone: string = GROUP_TIME_ZONE): string {
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone }).format(
    date,
  );
}

/** Up to two initials: "Anna Rossi" gives "AR", "mauro" gives "M". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : undefined]
    .map((word) => (word ? [...word][0] : ""))
    .join("");
  return letters.toLocaleUpperCase("it-IT") || "?";
}

export const WEEKDAYS = [
  "Lunedì",
  "Martedì",
  "Mercoledì",
  "Giovedì",
  "Venerdì",
  "Sabato",
  "Domenica",
] as const;

/** `1 membro`, `3 membri`. */
export function memberCountLabel(count: number): string {
  return count === 1 ? "1 membro" : `${count} membri`;
}

/** `Stati Uniti`, from an ISO 3166-1 code; the code itself when the runtime does not know it. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames("it-IT", { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** `inglese`, from an ISO 639-1 code; the code itself when the runtime does not know it. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames("it-IT", { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** `8,5/10 · 39.000 voti`; null while nobody has voted. */
export function ratingLabel(average: number | null, votes: number): string | null {
  if (average === null || votes <= 0) {
    return null;
  }
  const score = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(average);
  const count = new Intl.NumberFormat("it-IT").format(votes);
  return `${score}/10 · ${count} ${votes === 1 ? "voto" : "voti"}`;
}

/** `4,3 su 5 · 3 voti`, the group's own average; null while nobody has voted. */
export function groupRatingLabel(average: number | null, votes: number): string | null {
  if (average === null || votes <= 0) {
    return null;
  }
  const score = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(average);
  return `${score} su 5 · ${votes} ${votes === 1 ? "voto" : "voti"}`;
}

/** `8,5`, the TMDB average on a card; null when there is no vote. */
export function formatVote(average: number | null): string | null {
  return average === null || average <= 0
    ? null
    : new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(average);
}

/**
 * The plot to show: the Italian one, else the English one marked as such, else nothing. The
 * caller words the empty case.
 */
export function plotOf(
  overview: string,
  fallbackOverview: string | null | undefined,
): { text: string; english: boolean } | null {
  if (overview.trim()) {
    return { text: overview, english: false };
  }
  return fallbackOverview?.trim() ? { text: fallbackOverview, english: true } : null;
}
