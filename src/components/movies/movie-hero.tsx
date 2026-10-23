import Image from "next/image";
import type { ReactNode } from "react";
import { imageUrl } from "@/lib/tmdb/images";
import { MoviePoster } from "./movie-poster";

/**
 * The backdrop spans the viewport, so it has no side edges, and fades out at the top and bottom with a mask instead of a blur filter: a filter on a large
 * image is costly on cheap phones (risk 3 in docs/PLAN-DESIGN.md).
 */
function Backdrop({ path }: { path: string | null }) {
  const src = imageUrl(path, "w780");
  if (!src) {
    return null;
  }
  return (
    <Image
      src={src}
      alt=""
      width={780}
      height={439}
      priority
      unoptimized
      className="pointer-events-none absolute -top-16 left-1/2 -z-10 h-80 w-screen max-w-none -translate-x-1/2 [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_40%,transparent)] object-cover opacity-30 sm:h-96"
    />
  );
}

/** The poster and the details of a movie over its backdrop; shared by the Home and the movie page. */
export function MovieHero({
  backdropPath,
  posterPath,
  title,
  decorativePoster = false,
  posterTransitionName,
  children,
}: {
  backdropPath: string | null;
  posterPath: string | null;
  title: string;
  /** True when the title is printed right next to the poster. */
  decorativePoster?: boolean;
  posterTransitionName?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative isolate">
      <Backdrop path={backdropPath} />
      <div className="grid gap-6 pt-2 sm:grid-cols-[minmax(0,14rem)_1fr] sm:pt-8">
        <MoviePoster
          path={posterPath}
          title={title}
          size="w500"
          priority
          decorative={decorativePoster}
          transitionName={posterTransitionName}
          className="shadow-raised mx-auto max-w-56 sm:mx-0"
        />
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </div>
  );
}
