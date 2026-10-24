import { HeaderSkeleton, LoadingShell, TimelineSkeleton } from "@/components/layout/page-skeletons";

export default function Loading() {
  return (
    <LoadingShell label="Caricamento dello storico">
      <HeaderSkeleton />
      <TimelineSkeleton />
    </LoadingShell>
  );
}
