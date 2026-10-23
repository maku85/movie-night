"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useRef, ViewTransition } from "react";

import { markInAppNavigation } from "@/lib/navigation-history";
import { cn } from "@/lib/utils";

// The catalogue is the only page laid out as a grid, so it gets the wider column.
const WIDE_PATHS = new Set(["/catalog"]);

export function PageShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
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
      className={cn(
        "animate-page-in mx-auto w-full flex-1 px-4 pt-6 pb-28 lg:pt-24 lg:pb-12",
        WIDE_PATHS.has(pathname) ? "max-w-5xl" : "max-w-3xl",
      )}
    >
      {/* Keyed by path: a new page replaces the old one with a short crossfade; a refresh keeps it. */}
      <ViewTransition key={pathname} enter="page-fade" exit="page-fade" default="none">
        {children}
      </ViewTransition>
    </main>
  );
}
