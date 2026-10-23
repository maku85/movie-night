import { HeaderSkeleton, ListRowsSkeleton, LoadingShell } from "@/components/layout/page-skeletons";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento dello storico">
      <HeaderSkeleton />
      <ListRowsSkeleton />
    </LoadingShell>
  );
}
