import { Search, X } from "lucide-react";
import { GroupLink } from "@/components/layout/group-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { languageName } from "@/lib/format";
import type { Genre } from "@/lib/tmdb/types";
import type { CatalogQuery } from "@/lib/validation/catalog";
import { filtersHref } from "./catalog-href";

export const SORT_LABELS = {
  popular: "Più popolari",
  rating: "Meglio valutati",
  newest: "Più recenti",
} as const;

/** The deck's orders: the same, and one of its own. */
export const DECK_SORT_LABELS = { ...SORT_LABELS, surprise: "A sorpresa" } as const;

/** The orders a list can use besides its own. */
export const LIST_SORT_LABELS = {
  rating: SORT_LABELS.rating,
  newest: SORT_LABELS.newest,
} as const;

export const RATING_OPTIONS = [6, 7, 8] as const;
export const RUNTIME_OPTIONS = [90, 120, 150] as const;
export const LANGUAGE_OPTIONS = ["it", "en", "fr", "es", "de", "ja", "ko"] as const;

const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase("it-IT") + text.slice(1);

/**
 * A plain GET form: it works without JavaScript and keeps the filters in the URL. The search
 * field and every filter are always in view; one submit button serves the whole form.
 */
export function CatalogFilters({
  query,
  genres,
  action,
  cards = false,
  list = false,
  extra = {},
}: {
  query: CatalogQuery;
  genres: Genre[];
  /** The page of the group where the form is sent. */
  action: string;
  /** The deck has no text search and ranks by rating unless told otherwise. */
  cards?: boolean;
  /** A list of the group: no text search, and the sort is optional (the list keeps its order). */
  list?: boolean;
  /** Parameters the page needs besides the filters, kept when the form is sent. */
  extra?: Record<string, string>;
}) {
  const noSearch = cards || list;
  return (
    <form
      action={action}
      method="get"
      aria-label={cards ? "Filtri del mazzo" : list ? "Filtri della lista" : "Cerca nel catalogo"}
      className="mb-4 space-y-3"
    >
      {cards ? <input type="hidden" name="view" value="cards" /> : null}
      {Object.entries(extra).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {noSearch ? null : (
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
      )}
      <div className="bg-card flex flex-wrap gap-3 rounded-2xl border p-4">
        {genres.length > 0 ? (
          <div className="min-w-40 flex-1 space-y-1.5">
            <label htmlFor="genre" className="text-sm font-medium">
              Genere
            </label>
            <NativeSelect id="genre" name="genre" defaultValue={query.genre ?? ""}>
              <option value="">Tutti</option>
              {genres.map((genre) => (
                <option key={genre.id} value={genre.id}>
                  {genre.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div className="w-32 space-y-1.5">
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
            placeholder="Es. 2014"
          />
        </div>
        <div className="min-w-40 flex-1 space-y-1.5">
          <label htmlFor="minRating" className="text-sm font-medium">
            Voto minimo
          </label>
          <NativeSelect id="minRating" name="minRating" defaultValue={query.minRating ?? ""}>
            <option value="">Qualsiasi</option>
            {RATING_OPTIONS.map((rating) => (
              <option key={rating} value={rating}>
                {rating} o più
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="min-w-40 flex-1 space-y-1.5">
          <label htmlFor="maxRuntime" className="text-sm font-medium">
            Durata massima
          </label>
          <NativeSelect id="maxRuntime" name="maxRuntime" defaultValue={query.maxRuntime ?? ""}>
            <option value="">Qualsiasi</option>
            {RUNTIME_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} minuti
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="min-w-40 flex-1 space-y-1.5">
          <label htmlFor="language" className="text-sm font-medium">
            Lingua originale
          </label>
          <NativeSelect id="language" name="language" defaultValue={query.language ?? ""}>
            <option value="">Tutte</option>
            {LANGUAGE_OPTIONS.map((code) => (
              <option key={code} value={code}>
                {capitalized(languageName(code))}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="min-w-40 flex-1 space-y-1.5">
          <label htmlFor="sort" className="text-sm font-medium">
            Ordina per
          </label>
          <NativeSelect
            id="sort"
            name="sort"
            defaultValue={query.sort ?? (cards ? "rating" : list ? "" : "popular")}
          >
            {list ? <option value="">Ordine della lista</option> : null}
            {Object.entries(cards ? DECK_SORT_LABELS : list ? LIST_SORT_LABELS : SORT_LABELS).map(
              ([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ),
            )}
          </NativeSelect>
        </div>
        {noSearch ? (
          <Button type="submit" className="w-full sm:w-auto">
            Applica i filtri
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** What is filtering the results, each with a link that removes just that filter. */
export function ActiveFilters({
  query,
  genres,
  cards = false,
  path = "/catalog",
  extra = {},
}: {
  query: CatalogQuery;
  genres: Genre[];
  cards?: boolean;
  /** The page the filters belong to, and the parameters it keeps besides them. */
  path?: string;
  extra?: Record<string, string>;
}) {
  const catalogHref = (q: CatalogQuery, changes: Partial<CatalogQuery>) =>
    filtersHref(path, q, changes, extra);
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
    query.sort && query.sort !== (cards ? "rating" : "popular")
      ? {
          key: "sort",
          label: DECK_SORT_LABELS[query.sort],
          href: catalogHref(query, { sort: undefined, page: 1 }),
        }
      : null,
    query.minRating
      ? {
          key: "minRating",
          label: `Voto ${query.minRating}+`,
          href: catalogHref(query, { minRating: undefined, page: 1 }),
        }
      : null,
    query.maxRuntime
      ? {
          key: "maxRuntime",
          label: `Fino a ${query.maxRuntime} min`,
          href: catalogHref(query, { maxRuntime: undefined, page: 1 }),
        }
      : null,
    query.language
      ? {
          key: "language",
          label: capitalized(languageName(query.language)),
          href: catalogHref(query, { language: undefined, page: 1 }),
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
          <GroupLink
            href={chip.href}
            className="bg-secondary text-secondary-foreground hover:bg-secondary/80 focus-visible:ring-ring relative inline-flex h-9 max-w-full items-center gap-1.5 rounded-full pr-2.5 pl-3.5 text-sm font-medium after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="truncate">{chip.label}</span>
            <X aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">Rimuovi il filtro</span>
          </GroupLink>
        </li>
      ))}
      {chips.length > 1 ? (
        <li>
          <GroupLink
            href={cards ? "/catalog?view=cards" : filtersHref(path, { page: 1 }, {}, extra)}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex h-11 items-center rounded-lg px-2 text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
          >
            Azzera tutto
          </GroupLink>
        </li>
      ) : null}
    </ul>
  );
}
