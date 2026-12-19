"use client";

import { APP_CONTAINER } from "@/components/layout/container";
import { useGroupPathname } from "@/components/layout/group-context";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";

// Pages that show TMDB data (posters, details, genres) or JustWatch's (streaming services); the
// credit is required only there.
const TMDB_PATHS = new Set(["/", "/watchlist", "/history", "/stats"]);
const TMDB_PREFIXES = [
  "/catalog",
  "/movies/",
  "/members/",
  "/admin/providers",
  "/admin/selections",
];

export const showsTmdbData = (pathname: string) =>
  TMDB_PATHS.has(pathname) || TMDB_PREFIXES.some((prefix) => pathname.startsWith(prefix));

/** The page footer; empty padding on pages without TMDB data, so the bottom bar is still cleared. */
export function TmdbFooter() {
  const pathname = useGroupPathname();
  return (
    <footer className={`${APP_CONTAINER} px-4 pt-10 pb-28 lg:pb-12`}>
      {showsTmdbData(pathname) ? <TmdbAttribution /> : null}
    </footer>
  );
}
