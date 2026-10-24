import { HeaderSkeleton, LoadingShell } from "@/components/layout/page-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento in corso">
      <HeaderSkeleton description={false} />
      <Skeleton className="mb-6 h-40 w-full rounded-xl" />
      <Skeleton className="h-72 w-full rounded-xl" />
    </LoadingShell>
  );
}
