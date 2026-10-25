import { Skeleton } from "@/components/ui/skeleton";

/**
 * Placeholder for the results, in the shape of `MovieCard`. It sits inside `CatalogViewScope`, so
 * the same `data-catalog-view` that turns the grid into a list reshapes it, with no flash.
 */
export function ResultsSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="grid grid-cols-2 gap-x-3 gap-y-6 group-data-[catalog-view=list]/catalog:grid-cols-1 group-data-[catalog-view=list]/catalog:gap-y-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 xl:group-data-[catalog-view=list]/catalog:grid-cols-2"
    >
      <span className="sr-only">Caricamento dei risultati</span>
      {Array.from({ length: 6 }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
          key={i}
          className="flex flex-col gap-2 group-data-[catalog-view=list]/catalog:min-h-[17.625rem] group-data-[catalog-view=list]/catalog:flex-row group-data-[catalog-view=list]/catalog:gap-4 group-data-[catalog-view=list]/catalog:rounded-2xl group-data-[catalog-view=list]/catalog:border group-data-[catalog-view=list]/catalog:p-3"
        >
          <div className="group-data-[catalog-view=list]/catalog:w-24 group-data-[catalog-view=list]/catalog:shrink-0 sm:group-data-[catalog-view=list]/catalog:w-32">
            <Skeleton className="aspect-[2/3] w-full rounded-xl" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="space-y-1 px-0.5">
              <Skeleton className="h-10 w-full group-data-[catalog-view=list]/catalog:h-6 group-data-[catalog-view=list]/catalog:w-3/4" />
              <Skeleton className="h-5 w-1/3" />
            </div>
            <div className="hidden space-y-1.5 px-0.5 group-data-[catalog-view=list]/catalog:block">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-1/4" />
            </div>
            <Skeleton className="h-6 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Placeholder for the swipe deck: the card, with its poster and text, and the two buttons. */
export function DeckSkeleton() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-md">
      <span className="sr-only">Caricamento del mazzo</span>
      <Skeleton className="mb-3 h-10 w-full" />
      <div className="bg-card border-border flex gap-4 rounded-2xl border p-3">
        <div className="w-2/5 shrink-0">
          <Skeleton className="aspect-[2/3] w-full rounded-xl" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
      <div className="mt-5 flex gap-3">
        <Skeleton className="h-12 flex-1" />
        <Skeleton className="h-12 flex-1" />
      </div>
    </div>
  );
}
