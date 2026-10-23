import type { z } from "zod";
import type { movieDetailsSchema, searchResultSchema, watchProvidersSchema } from "./schemas";
import { MONETIZATION_TYPES, type MovieDetails, type MovieSummary, type Offer } from "./types";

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
  };
}

export function toMovieDetails(raw: z.infer<typeof movieDetailsSchema>): MovieDetails {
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
