import { HeaderSkeleton, LoadingShell } from "@/components/layout/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento del profilo">
      <HeaderSkeleton description={false} />
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-11 w-full" />
      </div>
    </LoadingShell>
  );
}
