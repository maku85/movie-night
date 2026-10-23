import { HeaderSkeleton, ListRowsSkeleton, LoadingShell } from "@/components/layout/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento delle liste">
      <HeaderSkeleton />
      <div className="mb-6 flex gap-2">
        <Skeleton className="h-11 w-32 rounded-lg" />
        <Skeleton className="h-11 w-36 rounded-lg" />
      </div>
      <ListRowsSkeleton />
    </LoadingShell>
  );
}
