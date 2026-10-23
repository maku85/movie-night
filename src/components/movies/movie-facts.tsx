import { ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { countryName, joinNames, languageName, ratingLabel } from "@/lib/format";
import type { MovieExtras } from "@/lib/tmdb/types";

/** The trailer link, the people and the numbers behind a movie. Nothing renders without extras. */
export function MovieFacts({ extras }: { extras: MovieExtras | null }) {
  if (!extras) {
    return null;
  }
  const facts: [string, string][] = [
    ["Regia", joinNames(extras.directors)],
    ["Sceneggiatura", joinNames(extras.writers)],
    ["Paese", joinNames(extras.countries.map(countryName))],
    ["Lingua originale", extras.originalLanguage ? languageName(extras.originalLanguage) : ""],
    ["Valutazione TMDB", ratingLabel(extras.voteAverage, extras.voteCount) ?? ""],
  ];
  const shown = facts.filter(([, value]) => value);

  return (
    <>
      {extras.trailerKey ? (
        <a
          href={`https://www.youtube.com/watch?v=${encodeURIComponent(extras.trailerKey)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline", className: "sm:w-auto" })}
        >
          <ExternalLink aria-hidden />
          Guarda il trailer
          <span className="sr-only"> (si apre su YouTube, in una nuova scheda)</span>
        </a>
      ) : null}
      {shown.length > 0 ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {shown.map(([term, value]) => (
            <div key={term} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {extras.cast.length > 0 ? (
        <section aria-labelledby="movie-cast" className="space-y-2">
          <h2 id="movie-cast" className="text-section">
            Cast
          </h2>
          <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {extras.cast.map((member) => (
              <li key={`${member.name}-${member.character}`}>
                <span className="font-medium">{member.name}</span>
                {member.character ? (
                  <span className="text-muted-foreground"> · {member.character}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
