import Image from "next/image";
import type { ReactNode } from "react";
import { imageUrl } from "@/lib/tmdb/images";
import { cn } from "@/lib/utils";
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
  aside,
  narrow = false,
  children,
}: {
  backdropPath: string | null;
  posterPath: string | null;
  title: string;
  /** True when the title is printed right next to the poster. */
  decorativePoster?: boolean;
  posterTransitionName?: string;
  /** Under the poster from 1024 px, so the text beside it stays short; under everything below that. */
  aside?: ReactNode;
  /** Keeps the content in a reading column while the backdrop still spans the page. */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="relative isolate">
      <Backdrop path={backdropPath} />
      <div
        className={cn(
          "grid gap-4 pt-2 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-6 sm:pt-8",
          aside && "lg:grid-cols-[minmax(0,18rem)_1fr]",
          narrow && "max-w-3xl",
        )}
      >
        <MoviePoster
          path={posterPath}
          title={title}
          size="w500"
          priority
          decorative={decorativePoster}
          transitionName={posterTransitionName}
          className={cn(
            "shadow-raised mx-auto max-w-36 sm:mx-0 sm:max-w-56",
            aside && "lg:max-w-72",
          )}
        />
        <div
          className={cn(
            "min-w-0 space-y-4",
            aside && "lg:col-start-2 lg:row-span-2 lg:row-start-1",
          )}
        >
          {children}
        </div>
        {aside ? (
          <div className="min-w-0 sm:col-span-2 lg:col-span-1 lg:col-start-1 lg:row-start-2">
            {aside}
          </div>
        ) : null}
      </div>
    </div>
  );
}
