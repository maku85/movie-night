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
