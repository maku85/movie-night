export type StatsScreening = {
  runtimeMinutes: number | null;
  genres: readonly { id: number; name: string }[];
  /** Who proposed the movie, frozen when it was selected. */
  proposers: readonly { profileId: string; displayName: string }[];
  /** Providers of the group that offered the movie when it was watched; null if never recorded. */
  providers: readonly { id: number; name: string }[] | null;
  /** Average of the votes, or null with none (or with the ratings feature off). */
  ratingAverage: number | null;
};

export type StatsAttendee = { profileId: string; displayName: string };

export type Ranked = { key: string; name: string; count: number };

export type GenreStat = { id: number; name: string; films: number; averageScore: number | null };

export type GroupStats = {
  screenings: number;
  totalMinutes: number;
  withoutRuntime: number;
  genres: GenreStat[];
  providers: Ranked[];
  /** Screenings whose platform was never recorded or was not in the cache. */
  unknownPlatform: number;
  luckyProposers: Ranked[];
  /** Null when attendance is not tracked: there is nothing to rank. */
  topAttendees: Ranked[] | null;
};

const byCountThenName = (a: Ranked, b: Ranked) =>
  b.count - a.count || a.name.localeCompare(b.name, "it");

function rank(counts: Map<string, { name: string; count: number }>): Ranked[] {
  return [...counts.entries()]
    .map(([key, { name, count }]) => ({ key, name, count }))
    .sort(byCountThenName);
}

function bump(counts: Map<string, { name: string; count: number }>, key: string, name: string) {
  const entry = counts.get(key);
  if (entry) {
    entry.count += 1;
    // The later screenings come last, so the name ends up being the most recent one.
    entry.name = name;
  } else {
    counts.set(key, { name, count: 1 });
  }
}

/**
 * Everything on the statistics page, from rows already read. Pure so that it can be tested with
 * small inputs. `screenings` must be oldest first, so that a member who changed name shows the
 * latest one. A movie with several genres counts in each of them.
 */
export function computeStats(
  screenings: readonly StatsScreening[],
  attendees: readonly StatsAttendee[] | null,
): GroupStats {
  let totalMinutes = 0;
  let withoutRuntime = 0;
  let unknownPlatform = 0;
  const genres = new Map<number, { name: string; films: number; scores: number[] }>();
  const providers = new Map<string, { name: string; count: number }>();
  const lucky = new Map<string, { name: string; count: number }>();

  for (const screening of screenings) {
    if (screening.runtimeMinutes && screening.runtimeMinutes > 0) {
      totalMinutes += screening.runtimeMinutes;
    } else {
      withoutRuntime += 1;
    }
    for (const genre of screening.genres) {
      const entry = genres.get(genre.id) ?? { name: genre.name, films: 0, scores: [] };
      entry.films += 1;
      if (screening.ratingAverage !== null) {
        entry.scores.push(screening.ratingAverage);
      }
      genres.set(genre.id, entry);
    }
    if (screening.providers === null || screening.providers.length === 0) {
      unknownPlatform += 1;
    } else {
      for (const provider of screening.providers) {
        bump(providers, String(provider.id), provider.name);
      }
    }
    for (const proposer of screening.proposers) {
      bump(lucky, proposer.profileId, proposer.displayName);
    }
  }

  let topAttendees: Ranked[] | null = null;
  if (attendees) {
    const present = new Map<string, { name: string; count: number }>();
    for (const attendee of attendees) {
      bump(present, attendee.profileId, attendee.displayName);
    }
    topAttendees = rank(present);
  }

  return {
    screenings: screenings.length,
    totalMinutes,
    withoutRuntime,
    genres: [...genres.entries()]
      .map(([id, { name, films, scores }]) => ({
        id,
        name,
        films,
        averageScore: scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
      }))
      .sort((a, b) => b.films - a.films || a.name.localeCompare(b.name, "it")),
    providers: rank(providers),
    unknownPlatform,
    luckyProposers: rank(lucky),
    topAttendees,
  };
}
