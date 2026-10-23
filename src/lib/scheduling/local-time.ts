import { Temporal } from "@js-temporal/polyfill";

const LOCAL_FORMAT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** True for `YYYY-MM-DDTHH:mm`, the value of a `datetime-local` input. */
export function isLocalDateTime(value: string): boolean {
  if (!LOCAL_FORMAT.test(value)) {
    return false;
  }
  try {
    Temporal.PlainDateTime.from(value, { overflow: "reject" });
    return true;
  } catch {
    return false;
  }
}

/**
 * The instant a wall-clock time corresponds to in a time zone. A time that does not exist (the
 * hour skipped in spring) moves forward; one that happens twice (autumn) takes the first.
 */
export function localDateTimeToDate(local: string, timeZone: string): Date {
  if (!isLocalDateTime(local)) {
    throw new RangeError("Expected a date and time like 2026-03-05T21:00");
  }
  const zoned = Temporal.PlainDateTime.from(local).toZonedDateTime(timeZone, {
    disambiguation: "compatible",
  });
  return new Date(zoned.epochMilliseconds);
}

/** The wall-clock time of an instant in a time zone, as a `datetime-local` value. */
export function dateToLocalInput(date: Date, timeZone: string): string {
  const zoned = Temporal.Instant.fromEpochMilliseconds(date.getTime()).toZonedDateTimeISO(timeZone);
  return zoned.toPlainDateTime().toString({ smallestUnit: "minute" });
}
