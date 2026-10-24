import { HeaderSkeleton, LoadingShell } from "@/components/layout/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { ResultsSkeleton } from "./results-skeleton";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento del catalogo">
      <HeaderSkeleton />
      <div className="mb-4 space-y-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-28" />
      </div>
      <ResultsSkeleton />
    </LoadingShell>
  );
}
