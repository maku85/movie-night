import { z } from "zod";
import { SURPRISE_WINDOW } from "@/lib/swipe-order";

const MAX_PAGE = 500;
const FIRST_FILM_YEAR = 1870;

const optionalInt = (min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).optional();

export const CATALOG_SORTS = ["popular", "rating", "newest"] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];
/** The deck adds an order of its own; the grid and the list never get it. */
export const DECK_SORTS = [...CATALOG_SORTS, "surprise"] as const;

export const catalogQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  genre: optionalInt(1, 1_000_000),
  year: optionalInt(FIRST_FILM_YEAR, new Date().getFullYear() + 5),
  // Without a text search these go to TMDB; with one they only trim the results of the page.
  sort: z.enum(DECK_SORTS).optional(),
  minRating: optionalInt(1, 9),
  maxRuntime: optionalInt(30, 600),
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .optional(),
  /** `cards` shows the swipe deck instead of the results; anything else is the grid or the list. */
  view: z.enum(["cards"]).optional(),
});

export type CatalogQuery = z.infer<typeof catalogQuerySchema>;

/** What the deck takes from a catalog query: the filters TMDB can apply, not the text search or the page. */
export const deckFiltersSchema = catalogQuerySchema.pick({
  genre: true,
  year: true,
  sort: true,
  minRating: true,
  maxRuntime: true,
  language: true,
});

export type DeckFilters = z.infer<typeof deckFiltersSchema>;

/** Where a surprise deck started, sent back by the client with each request for more cards. */
export const surpriseOrderSchema = z.object({
  start: z.int().min(1).max(SURPRISE_WINDOW),
  total: z.int().min(0).max(500),
});

/** The deck filters of a query, without the empty fields (the shape that crosses to the client). */
export function deckFiltersOf(query: CatalogQuery): DeckFilters {
  return deckFiltersSchema.parse(
    Object.fromEntries(
      Object.entries(query).filter(
        ([key, value]) => key in deckFiltersSchema.shape && value !== undefined,
      ),
    ),
  );
}

type RawParams = Record<string, string | string[] | undefined>;

/** Query-string values arrive as strings, arrays or empty strings: normalise them first. */
export function cleanParams(params: RawParams): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined && first.trim() !== "") {
      cleaned[key] = first;
    }
  }
  return cleaned;
}

/** For API routes: invalid input is an error. */
export function parseCatalogQuery(params: RawParams): CatalogQuery {
  return catalogQuerySchema.parse(cleanParams(params));
}

/** For pages: an invalid filter in the URL is dropped instead of breaking the page. */
export function parseCatalogQueryLeniently(params: RawParams): CatalogQuery {
  const cleaned = cleanParams(params);
  const parsed = catalogQuerySchema.safeParse(cleaned);
  if (parsed.success) {
    return parsed.data;
  }
  const invalid = new Set(parsed.error.issues.map((issue) => String(issue.path[0])));
  return catalogQuerySchema.parse(
    Object.fromEntries(Object.entries(cleaned).filter(([key]) => !invalid.has(key))),
  );
}

export const providerIdsSchema = z.object({
  providerIds: z.array(z.number().int().positive()).min(1).max(30),
});

export const tmdbIdParam = z.coerce.number().int().positive();
