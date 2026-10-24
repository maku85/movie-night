import { HeaderSkeleton, ListRowsSkeleton, LoadingShell } from "@/components/layout/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento delle liste">
      <HeaderSkeleton />
      <Skeleton className="mb-6 h-[3.25rem] w-full rounded-xl" />
      <ListRowsSkeleton />
    </LoadingShell>
  );
}
