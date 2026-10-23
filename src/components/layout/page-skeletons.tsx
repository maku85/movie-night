import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";

/** Wraps a page placeholder so assistive technology announces the wait once. */
export function LoadingShell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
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
    <div className="grid gap-6 sm:grid-cols-[minmax(0,14rem)_1fr]">
      <Skeleton className="aspect-[2/3] w-full max-w-56 rounded-xl" />
      <div className="space-y-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-11 w-40" />
      </div>
    </div>
  );
}

export function ListRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <ul className="space-y-4">
      {Array.from({ length: rows }, (_, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
          key={i}
          className="grid grid-cols-[5rem_1fr] gap-4 rounded-xl border p-3 sm:grid-cols-[7rem_1fr]"
        >
          <Skeleton className="aspect-[2/3] w-full rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}
