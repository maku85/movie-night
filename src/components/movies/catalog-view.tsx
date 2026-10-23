"use client";

import { LayoutGrid, List } from "lucide-react";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

export const CATALOG_VIEW_KEY = "movie-night:catalog-view";
export const CATALOG_SCOPE_ID = "catalog-scope";

type View = "grid" | "list";

// Kept in memory too, so the switch still works for the session where storage is blocked.
let remembered: View = "grid";
const listeners = new Set<() => void>();

function readView(): View {
  try {
    remembered = localStorage.getItem(CATALOG_VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    // Blocked storage: keep what this session chose.
  }
  return remembered;
}

function saveView(view: View) {
  remembered = view;
  try {
    localStorage.setItem(CATALOG_VIEW_KEY, view);
  } catch {
    // The choice then lasts until the page is closed.
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const OPTIONS: { view: View; label: string; icon: typeof List }[] = [
  { view: "grid", label: "Griglia", icon: LayoutGrid },
  { view: "list", label: "Elenco", icon: List },
];

/**
 * Switches the catalogue between a grid of posters and a list of cards with the plot, and
 * remembers the choice in the browser. The server cannot know it, so the page is always sent as
 * a grid; the inline script of `CatalogViewScope` fixes that before the first paint, and this
 * component fixes it again whenever it appears on a page reached without a reload.
 */
export function CatalogViewToggle() {
  const view = useSyncExternalStore(subscribe, readView, () => "grid" as View);

  // Reads the storage itself rather than `view`: during hydration `view` is still the server's.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `view` is what triggers the change
  useLayoutEffect(() => {
    document.getElementById(CATALOG_SCOPE_ID)?.setAttribute("data-catalog-view", readView());
  }, [view]);

  return (
    <fieldset className="bg-secondary m-0 flex min-w-0 rounded-xl border-0 p-1">
      <legend className="sr-only">Visualizzazione</legend>
      {OPTIONS.map(({ view: option, label, icon: Icon }) => (
        <button
          key={option}
          type="button"
          aria-pressed={view === option}
          onClick={() => saveView(option)}
          className={cn(
            "focus-visible:ring-ring flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none",
            view === option
              ? "bg-primary text-primary-foreground shadow-raised"
              : "text-secondary-foreground hover:bg-background/40",
          )}
        >
          <Icon aria-hidden className="size-4" />
          <span className="sr-only sm:not-sr-only">{label}</span>
        </button>
      ))}
    </fieldset>
  );
}
