import { Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Genre } from "@/lib/tmdb/types";
import type { CatalogQuery } from "@/lib/validation/catalog";
import { catalogHref } from "./catalog-href";

/**
 * A plain GET form: it works without JavaScript and keeps the filters in the URL. The search
 * field is always in view; genre and year sit in a panel that opens on demand.
 */
export function CatalogFilters({ query, genres }: { query: CatalogQuery; genres: Genre[] }) {
  const activeFilters = Number(Boolean(query.genre)) + Number(Boolean(query.year));
  return (
    <form action="/catalog" method="get" aria-label="Cerca nel catalogo" className="mb-4 space-y-3">
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="q" className="sr-only">
            Cerca un film
          </label>
          <Input
            id="q"
            name="q"
            type="search"
            defaultValue={query.q ?? ""}
            maxLength={100}
            placeholder="Cerca un titolo"
          />
        </div>
        <Button type="submit">
          <Search aria-hidden />
          Cerca
        </Button>
      </div>
      <details className="group">
        <summary className="border-border hover:bg-muted focus-visible:ring-ring group-open:bg-muted inline-flex h-11 cursor-pointer list-none items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal aria-hidden className="size-4" />
          Filtri
          {activeFilters > 0 ? (
            <span className="bg-primary text-primary-foreground text-meta inline-flex min-w-5 items-center justify-center rounded-full px-1.5 font-semibold tabular-nums">
              {activeFilters}
              <span className="sr-only"> attivi</span>
            </span>
          ) : null}
        </summary>
        <div className="bg-card mt-3 flex flex-wrap gap-3 rounded-2xl border p-4">
          {genres.length > 0 ? (
            <div className="min-w-40 flex-1 space-y-1.5">
              <label htmlFor="genre" className="text-sm font-medium">
                Genere
              </label>
              <select
                id="genre"
                name="genre"
                defaultValue={query.genre ?? ""}
                className="border-input bg-background h-11 w-full rounded-lg border px-3 text-sm"
              >
                <option value="">Tutti</option>
                {genres.map((genre) => (
                  <option key={genre.id} value={genre.id}>
                    {genre.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="w-28 space-y-1.5">
            <label htmlFor="year" className="text-sm font-medium">
              Anno
            </label>
            <Input
              id="year"
              name="year"
              type="number"
              inputMode="numeric"
              min={1870}
              max={new Date().getFullYear() + 5}
              defaultValue={query.year ?? ""}
              placeholder="2014"
            />
          </div>
          <Button type="submit" variant="outline" className="w-full">
            Applica i filtri
          </Button>
        </div>
      </details>
    </form>
  );
}

/** What is filtering the results, each with a link that removes just that filter. */
export function ActiveFilters({ query, genres }: { query: CatalogQuery; genres: Genre[] }) {
  const chips = [
    query.q
      ? { key: "q", label: `“${query.q}”`, href: catalogHref(query, { q: undefined, page: 1 }) }
      : null,
    query.genre
      ? {
          key: "genre",
          label: genres.find((genre) => genre.id === query.genre)?.name ?? "Genere",
          href: catalogHref(query, { genre: undefined, page: 1 }),
        }
      : null,
    query.year
      ? {
          key: "year",
          label: String(query.year),
          href: catalogHref(query, { year: undefined, page: 1 }),
        }
      : null,
  ].filter((chip) => chip !== null);

  if (chips.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Filtri attivi" className="mb-4 flex flex-wrap gap-2">
      {chips.map((chip) => (
        <li key={chip.key}>
          <Link
            href={chip.href}
            className="bg-secondary text-secondary-foreground hover:bg-secondary/80 focus-visible:ring-ring relative inline-flex h-9 max-w-full items-center gap-1.5 rounded-full pr-2.5 pl-3.5 text-sm font-medium after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="truncate">{chip.label}</span>
            <X aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">Rimuovi il filtro</span>
          </Link>
        </li>
      ))}
      {chips.length > 1 ? (
        <li>
          <Link
            href="/catalog"
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex h-11 items-center rounded-lg px-2 text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
          >
            Azzera tutto
          </Link>
        </li>
      ) : null}
    </ul>
  );
}
