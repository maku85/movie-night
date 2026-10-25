"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, ViewTransition } from "react";

import { APP_CONTAINER } from "@/components/layout/container";
import { useGroupPathname } from "@/components/layout/group-context";
import { markInAppNavigation } from "@/lib/navigation-history";
import { cn } from "@/lib/utils";

// Pages laid out as a grid on desktop get the full width; the others keep a reading column.
// The Home is wide so its backdrop is centred on the viewport; its content narrows itself.
const WIDE_PATHS = new Set(["/", "/catalog", "/watchlist", "/history", "/stats"]);

// The administration has its own columns (section list and page), so it caps the page width itself.
const isWide = (pathname: string) =>
  WIDE_PATHS.has(pathname) || pathname.startsWith("/movies/") || /^\/admin(\/|$)/.test(pathname);

export function PageShell({ children }: { children: ReactNode }) {
  const pathname = useGroupPathname();
  const first = useRef(true);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the pathname is the trigger, not a value read
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    markInAppNavigation();
  }, [pathname]);

  return (
    <main
      id="main"
      tabIndex={-1}
      className={cn("animate-page-in flex-1 px-4 pt-6 lg:pt-24", APP_CONTAINER)}
    >
      {/* Keyed by path: a new page replaces the old one with a short crossfade; a refresh keeps it. */}
      <ViewTransition key={pathname} enter="page-fade" exit="page-fade" default="none">
        {/* Narrow pages stay on the left edge, aligned with the bar, until their desktop layouts use the width. */}
        <div className={isWide(pathname) ? undefined : "max-w-3xl"}>{children}</div>
      </ViewTransition>
    </main>
  );
}
