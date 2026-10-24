"use client";

import { Undo2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { GroupLink, useGroup } from "@/components/layout/group-context";
import { MoviePoster } from "@/components/movies/movie-poster";
import { Button } from "@/components/ui/button";
import { releaseYear } from "@/lib/format";
import { restoreAction } from "./actions";

type DismissedMovie = {
  id: string;
  tmdbId: number;
  title: string;
  releaseDate: string | null;
  posterPath: string | null;
};

export function DismissedList({ movies }: { movies: DismissedMovie[] }) {
  const { slug } = useGroup();
  const [pending, startTransition] = useTransition();
  const [restored, setRestored] = useState<ReadonlySet<string>>(new Set());

  function restore(movie: DismissedMovie) {
    startTransition(async () => {
      const result = await restoreAction(slug, movie.id);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setRestored((current) => new Set(current).add(movie.id));
      toast.success(`${movie.title} è tornato nel mazzo`);
    });
  }

  return (
    <ul className="space-y-3">
      {movies.map((movie) => {
        const year = releaseYear(movie.releaseDate);
        const back = restored.has(movie.id);
        return (
          <li
            key={movie.id}
            className="bg-card border-border flex items-center gap-3 rounded-xl border p-3"
          >
            <div className="w-14 shrink-0">
              <MoviePoster path={movie.posterPath} title={movie.title} size="w154" decorative />
            </div>
            <div className="min-w-0 flex-1">
              <GroupLink
                href={`/movies/${movie.tmdbId}`}
                className="font-medium break-words underline-offset-4 hover:underline"
              >
                {movie.title}
              </GroupLink>
              {year ? <p className="text-muted-foreground text-meta">{year}</p> : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending || back}
              className="py-2 whitespace-normal"
              onClick={() => restore(movie)}
            >
              <Undo2 aria-hidden />
              {back ? "Nel mazzo" : "Rimetti nel mazzo"}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
