import Image from "next/image";
import { cn } from "@/lib/utils";

const LOGO =
  "https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg";

/**
 * TMDB's required credit, plus JustWatch for the streaming availability data. TMDB's wording is
 * kept verbatim in English, as its terms prescribe, in its own `lang="en"` span. Both sentences
 * run on one line of text, which wraps on a narrow screen.
 */
export function TmdbAttribution({ className }: { className?: string }) {
  return (
    <aside className={cn("text-muted-foreground flex items-center gap-3 text-xs", className)}>
      <a
        href="https://www.themoviedb.org"
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0"
      >
        <Image
          src={LOGO}
          alt="TMDB"
          width={95}
          height={41}
          unoptimized
          className="h-4 w-[37px] max-w-none"
        />
      </a>
      <p>
        <span lang="en">
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </span>{" "}
        I dati sulla disponibilità nei servizi di streaming sono forniti da JustWatch.
      </p>
    </aside>
  );
}
