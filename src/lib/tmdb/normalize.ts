import type { z } from "zod";
import type { movieDetailsSchema, searchResultSchema, watchProvidersSchema } from "./schemas";
import {
  MONETIZATION_TYPES,
  type MovieDetails,
  type MovieExtras,
  type MovieSummary,
  type Offer,
} from "./types";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** TMDB sends an empty string, not null, for unknown dates. */
export function releaseDateOrNull(value: string | null | undefined): string | null {
  return value && DATE_PATTERN.test(value) ? value : null;
}

/** TMDB uses 0 for an unknown runtime. */
export function runtimeOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

function pathOrNull(value: string | null | undefined): string | null {
  return value?.startsWith("/") ? value : null;
}

/** Below this many votes an average says nothing: a short with three votes can show "10". */
export const MIN_VOTES_FOR_AVERAGE = 20;

/** TMDB reports 0 for a movie nobody has voted on. */
export function voteAverageOrNull(
  average: number | null | undefined,
  count: number | null | undefined,
): number | null {
  return average && (count ?? 0) >= MIN_VOTES_FOR_AVERAGE ? average : null;
}

export function toMovieSummary(raw: z.infer<typeof searchResultSchema>): MovieSummary {
  return {
    tmdbId: raw.id,
    title: raw.title.trim(),
    originalTitle: (raw.original_title || raw.title).trim(),
    overview: raw.overview.trim(),
    releaseDate: releaseDateOrNull(raw.release_date),
    posterPath: pathOrNull(raw.poster_path),
    backdropPath: pathOrNull(raw.backdrop_path),
    genreIds: raw.genre_ids,
    originalLanguage: raw.original_language || null,
    voteAverage: voteAverageOrNull(raw.vote_average, raw.vote_count),
    voteCount: raw.vote_count ?? 0,
  };
}

const CAST_SIZE = 8;
const WRITER_JOBS = new Set(["Screenplay", "Writer", "Novel"]);

type RawVideo = z.infer<typeof movieDetailsSchema>["videos"]["results"][number];

/**
 * Best YouTube trailer: language (the installation's, then English, then any), then official,
 * then most recent. English comes second because TMDB often has nothing else.
 */
export function pickTrailerKey(videos: readonly RawVideo[], language: string): string | null {
  const ranks: Record<string, number> = { en: 1, [language]: 0 };
  const rank = (video: RawVideo) => ranks[video.iso_639_1 ?? ""] ?? 2;
  const [best] = videos
    .filter((video) => video.site === "YouTube" && video.type === "Trailer")
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Number(b.official) - Number(a.official) ||
        (b.published_at ?? "").localeCompare(a.published_at ?? ""),
    );
  return best?.key ?? null;
}

function uniqueNames(names: readonly string[]): string[] {
  return [...new Set(names.map((name) => name.trim()).filter(Boolean))];
}

/** The English plot from the translations that came with the details, when there is one. */
function englishOverview(raw: z.infer<typeof movieDetailsSchema>): string | null {
  const english = raw.translations.translations.find((t) => t.iso_639_1 === "en");
  return english?.data.overview?.trim() || null;
}

export function toMovieExtras(
  raw: z.infer<typeof movieDetailsSchema>,
  language: string,
): MovieExtras {
  return {
    tagline: raw.tagline?.trim() || null,
    voteAverage: voteAverageOrNull(raw.vote_average, raw.vote_count),
    voteCount: raw.vote_count ?? 0,
    originalLanguage: raw.original_language || null,
    countries: raw.production_countries.map((country) => country.iso_3166_1),
    directors: uniqueNames(
      raw.credits.crew.filter((member) => member.job === "Director").map((m) => m.name),
    ),
    writers: uniqueNames(
      raw.credits.crew.filter((member) => WRITER_JOBS.has(member.job)).map((m) => m.name),
    ),
    cast: [...raw.credits.cast]
      .sort((a, b) => a.order - b.order)
      .slice(0, CAST_SIZE)
      .map((member) => ({ name: member.name.trim(), character: member.character?.trim() || null })),
    trailerKey: pickTrailerKey(raw.videos.results, language),
    fallbackOverview: raw.overview.trim() ? null : englishOverview(raw),
  };
}

/** `language` is the ISO 639-1 code the installation reads TMDB in, which ranks the trailers. */
export function toMovieDetails(
  raw: z.infer<typeof movieDetailsSchema>,
  language: string,
): MovieDetails {
  return {
    tmdbId: raw.id,
    title: raw.title.trim(),
    originalTitle: (raw.original_title || raw.title).trim(),
    overview: raw.overview.trim(),
    releaseDate: releaseDateOrNull(raw.release_date),
    posterPath: pathOrNull(raw.poster_path),
    backdropPath: pathOrNull(raw.backdrop_path),
    runtimeMinutes: runtimeOrNull(raw.runtime),
    genres: raw.genres,
    extras: toMovieExtras(raw, language),
  };
}

/** The offers of one country. An unlisted country means no offers, not an error. */
export function toOffers(raw: z.infer<typeof watchProvidersSchema>, region: string): Offer[] {
  const country = raw.results[region.toUpperCase()];
  if (!country) {
    return [];
  }
  const offers = new Map<string, Offer>();
  for (const monetizationType of MONETIZATION_TYPES) {
    for (const provider of country[monetizationType] ?? []) {
      offers.set(`${provider.provider_id}:${monetizationType}`, {
        providerId: provider.provider_id,
        monetizationType,
      });
    }
  }
  return [...offers.values()];
}
