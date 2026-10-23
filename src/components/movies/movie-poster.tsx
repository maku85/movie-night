import { Film } from "lucide-react";
import Image from "next/image";
import { type ReactElement, ViewTransition } from "react";
import { imageUrl, type PosterSize } from "@/lib/tmdb/images";
import { cn } from "@/lib/utils";

const WIDTH: Record<PosterSize, number> = { w154: 154, w342: 342, w500: 500, w780: 780 };

export function MoviePoster({
  path,
  title,
  size = "w342",
  decorative = false,
  priority = false,
  transitionName,
  className,
}: {
  path: string | null;
  title: string;
  size?: PosterSize;
  /** True when the title is printed right next to the poster. */
  decorative?: boolean;
  priority?: boolean;
  /** Gives the poster an identity, so it travels from the catalogue grid to the movie page. */
  transitionName?: string;
  className?: string;
}) {
  const src = imageUrl(path, size);
  const frame = cn("bg-muted aspect-[2/3] w-full overflow-hidden rounded-xl", className);
  const shared = (poster: ReactElement) =>
    transitionName ? (
      <ViewTransition name={transitionName} share="poster-morph" default="none">
        {poster}
      </ViewTransition>
    ) : (
      poster
    );

  if (!src) {
    const placeholder = <Film aria-hidden className="size-8" />;
    const missing = cn(frame, "text-muted-foreground flex items-center justify-center");
    return shared(
      decorative ? (
        <div className={missing}>{placeholder}</div>
      ) : (
        <div role="img" aria-label={`Locandina non disponibile per ${title}`} className={missing}>
          {placeholder}
        </div>
      ),
    );
  }
  return shared(
    <Image
      src={src}
      alt={decorative ? "" : `Locandina di ${title}`}
      width={WIDTH[size]}
      height={Math.round(WIDTH[size] * 1.5)}
      priority={priority}
      unoptimized
      className={cn(frame, "object-cover")}
    />,
  );
}
