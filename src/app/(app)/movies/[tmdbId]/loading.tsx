import { LoadingShell, MovieHeroSkeleton } from "@/components/layout/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento del film">
      <Skeleton className="mb-2 -ml-3 h-11 w-28" />
      <MovieHeroSkeleton />
    </LoadingShell>
  );
}
