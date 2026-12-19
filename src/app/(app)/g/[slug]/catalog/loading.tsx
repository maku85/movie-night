import { headers } from "next/headers";
import { HeaderSkeleton, LoadingShell } from "@/components/layout/page-skeletons";
import { CatalogViewScope } from "@/components/movies/catalog-view-scope";
import { Skeleton } from "@/components/ui/skeleton";
import { ResultsSkeleton } from "./results-skeleton";

export default async function Loading() {
  // The CSP blocks the scope's inline script without the request's nonce (src/proxy.ts).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <LoadingShell label="Caricamento del catalogo">
      <HeaderSkeleton />
      <div className="mb-4 space-y-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-28" />
      </div>
      <CatalogViewScope nonce={nonce}>
        <ResultsSkeleton />
      </CatalogViewScope>
    </LoadingShell>
  );
}
