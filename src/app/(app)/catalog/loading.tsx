import { HeaderSkeleton, LoadingShell } from "@/components/layout/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { ResultsSkeleton } from "./results-skeleton";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento del catalogo">
      <HeaderSkeleton />
      <Skeleton className="mb-6 h-32 w-full rounded-xl" />
      <ResultsSkeleton />
    </LoadingShell>
  );
}
