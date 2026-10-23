import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Genre } from "@/lib/tmdb/types";
import type { CatalogQuery } from "@/lib/validation/catalog";

/** A plain GET form: it works without JavaScript and keeps the filters in the URL. */
export function CatalogFilters({ query, genres }: { query: CatalogQuery; genres: Genre[] }) {
  const hasFilters = Boolean(query.q || query.genre || query.year);
  return (
    <form action="/catalog" method="get" aria-label="Cerca nel catalogo" className="mb-6 space-y-3">
      <div className="space-y-1.5">
        <label htmlFor="q" className="text-sm font-medium">
          Cerca un film
        </label>
        <Input
          id="q"
          name="q"
          type="search"
          defaultValue={query.q ?? ""}
          maxLength={100}
          placeholder="Titolo"
        />
      </div>
      <div className="flex gap-3">
        {genres.length > 0 ? (
          <div className="min-w-0 flex-1 space-y-1.5">
            <label htmlFor="genre" className="text-sm font-medium">
              Genere
            </label>
            <select
              id="genre"
              name="genre"
              defaultValue={query.genre ?? ""}
              className="border-input bg-background h-9 w-full rounded-lg border px-2.5 text-sm"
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
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit">Cerca</Button>
        {hasFilters ? (
          <Link
            href="/catalog"
            className="text-muted-foreground text-sm underline-offset-4 hover:underline"
          >
            Azzera
          </Link>
        ) : null}
      </div>
    </form>
  );
}
