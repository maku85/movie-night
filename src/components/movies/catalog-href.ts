import type { CatalogQuery } from "@/lib/validation/catalog";

/** The catalogue URL for a query, with some fields changed. Page 1 and empty fields are left out. */
export function catalogHref(query: CatalogQuery, changes: Partial<CatalogQuery> = {}): string {
  const next = { ...query, ...changes };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.genre) params.set("genre", String(next.genre));
  if (next.year) params.set("year", String(next.year));
  if (next.page && next.page > 1) params.set("page", String(next.page));
  const qs = params.toString();
  return qs ? `/catalog?${qs}` : "/catalog";
}
