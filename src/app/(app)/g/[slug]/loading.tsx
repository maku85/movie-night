import {
  HeaderSkeleton,
  LoadingShell,
  MovieHeroSkeleton,
} from "@/components/layout/page-skeletons";

// The Home page is the only one at this level; the other pages have their own loading.tsx.
export default function Loading() {
  return (
    <LoadingShell label="Caricamento in corso">
      <HeaderSkeleton />
      <MovieHeroSkeleton />
    </LoadingShell>
  );
}
