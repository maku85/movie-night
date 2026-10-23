import { Temporal } from "@js-temporal/polyfill";

export type WeeklySlot = {
  /** 1 = Monday ... 7 = Sunday, as in `group_settings`. */
  dayOfWeek: number;
  /** `HH:MM` or `HH:MM:SS`, local time in `timeZone`. */
  time: string;
  /** IANA time zone, e.g. `Europe/Rome`. */
  timeZone: string;
};

/**
 * The next time a weekly slot happens, strictly after `now`. Computed in the slot's own time zone,
 * so "Thursday 21:00" stays 21:00 on the wall clock across daylight saving changes.
 *
 * A local time that does not exist (the hour skipped in spring) moves forward; one that happens
 * twice (the hour repeated in autumn) takes the first occurrence.
 */
export function nextOccurrence(slot: WeeklySlot, now: Date): Date {
  if (!Number.isInteger(slot.dayOfWeek) || slot.dayOfWeek < 1 || slot.dayOfWeek > 7) {
    throw new RangeError("dayOfWeek must be between 1 (Monday) and 7 (Sunday)");
  }
  const time = Temporal.PlainTime.from(slot.time);
  const nowLocal = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(
    slot.timeZone,
  );

  const daysAhead = (slot.dayOfWeek - nowLocal.dayOfWeek + 7) % 7;
  let date = nowLocal.toPlainDate().add({ days: daysAhead });
  let candidate = date.toPlainDateTime(time).toZonedDateTime(slot.timeZone, {
    disambiguation: "compatible",
  });

  if (candidate.epochMilliseconds <= now.getTime()) {
    date = date.add({ days: 7 });
    candidate = date.toPlainDateTime(time).toZonedDateTime(slot.timeZone, {
      disambiguation: "compatible",
    });
  }
  return new Date(candidate.epochMilliseconds);
}
