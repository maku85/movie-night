import type { CatalogQuery } from "@/lib/validation/catalog";

/** The catalogue URL for a query, with some fields changed. Page 1 and empty fields are left out. */
export function catalogHref(query: CatalogQuery, changes: Partial<CatalogQuery> = {}): string {
  const next = { ...query, ...changes };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.genre) params.set("genre", String(next.genre));
  if (next.year) params.set("year", String(next.year));
  if (next.sort && next.sort !== "popular") params.set("sort", next.sort);
  if (next.minRating) params.set("minRating", String(next.minRating));
  if (next.maxRuntime) params.set("maxRuntime", String(next.maxRuntime));
  if (next.language) params.set("language", next.language);
  if (next.page && next.page > 1) params.set("page", String(next.page));
  if (next.view) params.set("view", next.view);
  const qs = params.toString();
  return qs ? `/catalog?${qs}` : "/catalog";
}
