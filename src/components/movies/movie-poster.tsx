import { Film } from "lucide-react";
import Image from "next/image";
import { imageUrl, type PosterSize } from "@/lib/tmdb/images";
import { cn } from "@/lib/utils";

const WIDTH: Record<PosterSize, number> = { w154: 154, w342: 342, w500: 500, w780: 780 };

export function MoviePoster({
  path,
  title,
  size = "w342",
  decorative = false,
  priority = false,
  className,
}: {
  path: string | null;
  title: string;
  size?: PosterSize;
  /** True when the title is printed right next to the poster. */
  decorative?: boolean;
  priority?: boolean;
  className?: string;
}) {
  const src = imageUrl(path, size);
  const frame = cn("bg-muted aspect-[2/3] w-full overflow-hidden rounded-xl", className);

  if (!src) {
    const placeholder = <Film aria-hidden className="size-8" />;
    const missing = cn(frame, "text-muted-foreground flex items-center justify-center");
    return decorative ? (
      <div className={missing}>{placeholder}</div>
    ) : (
      <div role="img" aria-label={`Locandina non disponibile per ${title}`} className={missing}>
        {placeholder}
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={decorative ? "" : `Locandina di ${title}`}
      width={WIDTH[size]}
      height={Math.round(WIDTH[size] * 1.5)}
      priority={priority}
      unoptimized
      className={cn(frame, "object-cover")}
    />
  );
}
