import { type ReactNode, ViewTransition } from "react";

import { Skeleton } from "@/components/ui/skeleton";

/** Wraps a page placeholder so assistive technology announces the wait once. */
export function LoadingShell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ViewTransition exit="skeleton-out" default="none">
      <div role="status" aria-busy="true">
        <span className="sr-only">{label}</span>
        {children}
      </div>
    </ViewTransition>
  );
}

/** Same box as PageHeader: a 32 px title line and, optionally, a 20 px description line. */
export function HeaderSkeleton({ description = true }: { description?: boolean }) {
  return (
    <div className="mb-6">
      <Skeleton className="h-8 w-48" />
      {description && <Skeleton className="mt-1 h-5 w-64 max-w-full" />}
    </div>
  );
}

/** Poster on the left, details on the right: the Home and movie detail layout. */
export function MovieHeroSkeleton() {
  return (
    <div className="grid gap-6 pt-2 sm:grid-cols-[minmax(0,14rem)_1fr] sm:pt-8">
      <Skeleton className="mx-auto aspect-[2/3] w-full max-w-56 rounded-xl sm:mx-0" />
      <div className="space-y-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </div>
  );
}

/** Compact cards of the lists: poster, three lines, the round bookmark. */
export function ListRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {Array.from({ length: rows }, (_, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
          key={i}
          className="flex gap-3 rounded-xl border p-3"
        >
          <Skeleton className="aspect-[2/3] w-16 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-7 w-2/3" />
          </div>
          <Skeleton className="size-11 shrink-0 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

/** A month heading and entries with the date column of the history timeline. */
export function TimelineSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div>
      <Skeleton className="mb-3 h-7 w-40" />
      <ul className="grid gap-3 lg:grid-cols-2">
        {Array.from({ length: rows }, (_, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            key={i}
            className="grid grid-cols-[3rem_1fr] gap-3"
          >
            <Skeleton className="mt-2 h-12 w-full" />
            <div className="grid grid-cols-[4rem_1fr] gap-3 rounded-xl border p-3">
              <Skeleton className="aspect-[2/3] w-full rounded-lg" />
              <div className="space-y-2">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/4" />
                <Skeleton className="h-6 w-1/2" />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
