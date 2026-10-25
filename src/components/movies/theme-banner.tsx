import { Sparkles } from "lucide-react";
import { GroupLink } from "@/components/layout/group-context";
import { catalogHref } from "@/components/movies/catalog-href";
import { themeFilters, themeLabel } from "@/lib/selection/theme";
import type { Theme } from "@/lib/validation/features";

/**
 * The theme announced for the next evening. With `catalogShortcuts` it also links to the catalogue
 * already filtered by the theme's genres (there is no decade filter in the catalogue).
 */
export function ThemeBanner({
  theme,
  summary,
  catalogShortcuts = false,
  view,
}: {
  theme: Theme;
  /** Already worded, e.g. "3 film su 8 rispettano il tema". */
  summary?: string;
  catalogShortcuts?: boolean;
  /** Keeps the shortcuts in the view the member is in: `cards` opens the deck already filtered. */
  view?: "cards";
}) {
  const filters = themeFilters(theme);
  return (
    <aside
      aria-label="Tema della prossima serata"
      className="bg-card border-border mb-5 space-y-2 rounded-xl border p-4"
    >
      <p className="text-muted-foreground text-meta flex items-center gap-1.5 font-medium tracking-wide uppercase">
        <Sparkles aria-hidden className="text-primary size-4" />
        Prossima serata a tema
      </p>
      <p className="text-lg leading-snug font-semibold">{themeLabel(theme)}</p>
      {theme.name ? <p className="text-muted-foreground text-sm">{filters}</p> : null}
      {summary ? <p className="text-sm">{summary}</p> : null}
      {catalogShortcuts && (theme.genres || theme.maxRuntime) ? (
        <ul aria-label="Cerca nel catalogo" className="flex flex-wrap gap-2 pt-1">
          {(theme.genres ?? [undefined]).map((genre) => (
            <li key={genre?.id ?? "any"}>
              <GroupLink
                href={catalogHref(
                  { page: 1, view },
                  { genre: genre?.id, maxRuntime: theme.maxRuntime },
                )}
                className="focus-visible:ring-ring hover:bg-muted inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
              >
                {genre ? `Cerca ${genre.name}` : "Cerca film della durata giusta"}
              </GroupLink>
            </li>
          ))}
        </ul>
      ) : null}
    </aside>
  );
}

/** How the theme shows on a screening that was drawn under it. */
export function ThemeTag({ theme }: { theme: Theme }) {
  return (
    <p className="text-muted-foreground text-meta flex items-center gap-1.5">
      <Sparkles aria-hidden className="text-primary size-4" />
      {`Serata a tema: ${themeLabel(theme)}`}
    </p>
  );
}
