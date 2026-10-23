import { z } from "zod";

// Shapes of the TMDB responses we rely on, taken from real API responses. Unknown fields are
// ignored, so TMDB adding fields never breaks us; missing or mistyped ones do.

const nullableString = z.string().nullish();

export const searchResultSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  original_title: z.string().default(""),
  overview: z.string().default(""),
  release_date: nullableString,
  poster_path: nullableString,
  backdrop_path: nullableString,
  genre_ids: z.array(z.number().int()).default([]),
  original_language: nullableString,
  vote_average: z.number().nullish(),
  vote_count: z.number().nullish(),
});

export const searchPageSchema = z.object({
  page: z.number().int(),
  total_pages: z.number().int(),
  total_results: z.number().int(),
  results: z.array(searchResultSchema),
});

export const movieDetailsSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  original_title: z.string().default(""),
  overview: z.string().default(""),
  release_date: nullableString,
  poster_path: nullableString,
  backdrop_path: nullableString,
  runtime: z.number().nullish(),
  genres: z.array(z.object({ id: z.number().int(), name: z.string() })).default([]),
  tagline: nullableString,
  vote_average: z.number().nullish(),
  vote_count: z.number().nullish(),
  original_language: nullableString,
  production_countries: z.array(z.object({ iso_3166_1: z.string() })).default([]),
  // Both come from `append_to_response`; a response without them still parses.
  videos: z
    .object({
      results: z.array(
        z.object({
          key: z.string(),
          site: z.string(),
          type: z.string(),
          iso_639_1: nullableString,
          official: z.boolean().default(false),
          published_at: nullableString,
        }),
      ),
    })
    .default({ results: [] }),
  translations: z
    .object({
      translations: z.array(
        z.object({
          iso_639_1: z.string(),
          data: z.object({ overview: nullableString }),
        }),
      ),
    })
    .default({ translations: [] }),
  credits: z
    .object({
      cast: z.array(
        z.object({ name: z.string(), character: nullableString, order: z.number().default(0) }),
      ),
      crew: z.array(z.object({ name: z.string(), job: z.string() })),
    })
    .default({ cast: [], crew: [] }),
});

const watchProviderSchema = z.object({
  provider_id: z.number().int(),
  provider_name: z.string(),
  logo_path: nullableString,
});

const countryOffersSchema = z.object({
  flatrate: z.array(watchProviderSchema).optional(),
  rent: z.array(watchProviderSchema).optional(),
  buy: z.array(watchProviderSchema).optional(),
  ads: z.array(watchProviderSchema).optional(),
  free: z.array(watchProviderSchema).optional(),
});

export const watchProvidersSchema = z.object({
  id: z.number().int(),
  results: z.record(z.string(), countryOffersSchema),
});

export const providerCatalogSchema = z.object({
  results: z.array(
    watchProviderSchema.extend({ display_priorities: z.record(z.string(), z.number()).optional() }),
  ),
});

export const genresSchema = z.object({
  genres: z.array(z.object({ id: z.number().int(), name: z.string() })),
});

export const errorBodySchema = z.object({
  status_code: z.number().optional(),
  status_message: z.string().optional(),
});
