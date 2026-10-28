"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { type Resolver, type ResolverResult, useForm } from "react-hook-form";
import { toast } from "sonner";
import { useGroup } from "@/components/layout/group-context";
import { RUNTIME_OPTIONS } from "@/components/movies/catalog-filters";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { apiErrorMessage } from "@/lib/errors";
import { formatRuntime } from "@/lib/format";
import { chooseSchema } from "@/lib/validation/api";
import { catalogQuerySchema } from "@/lib/validation/catalog";
import { validationMessage } from "@/lib/validation/messages";

const AVAILABILITY_LABELS: Record<string, string> = {
  ELIGIBLE: "Disponibilità verificata",
  UNKNOWN: "Disponibilità non verificabile ora: riprova più tardi",
  NOT_AVAILABLE: "Non disponibile sui servizi del gruppo",
  WATCHED: "Già visto dal gruppo",
  ACTIVE: "Già in programma",
};

function availabilityLabel(availability: string): string {
  return AVAILABILITY_LABELS[availability] ?? "Non idoneo";
}

type Movie = {
  tmdbId: number;
  title: string;
  releaseDate: string | null;
  availability: string;
  runtimeMinutes: number | null;
};

type SearchValues = { q: string; maxRuntime: string };

/** Searches the catalog and picks an eligible movie; the server gives it the announced date. */
export function MovieChooser() {
  const router = useRouter();
  const { api } = useGroup();
  const [movies, setMovies] = useState<Movie[]>([]);
  // A runtime alone is enough: without a title the search browses the group's services.
  const searchResolver: Resolver<SearchValues> = async (values) => {
    const parsed = catalogQuerySchema.safeParse({
      q: values.q.trim() || undefined,
      maxRuntime: values.maxRuntime || undefined,
      page: 1,
    });
    if (parsed.success && (parsed.data.q || parsed.data.maxRuntime)) {
      const result: ResolverResult<SearchValues> = { values, errors: {} };
      return result;
    }
    return {
      values: {},
      errors: { q: { type: "zod", message: "Inserisci un titolo valido o scegli una durata." } },
    };
  };
  const searchForm = useForm<SearchValues>({
    defaultValues: { q: "", maxRuntime: "" },
    resolver: searchResolver,
  });
  const [message, setMessage] = useState("");
  const [candidate, setCandidate] = useState<Movie | null>(null);
  const [busy, startTransition] = useTransition();

  async function search(values: SearchValues) {
    setMessage("");
    const params = new URLSearchParams({ page: "1" });
    if (values.q.trim()) params.set("q", values.q.trim());
    if (values.maxRuntime) params.set("maxRuntime", values.maxRuntime);
    try {
      const response = await fetch(api(`/movies/search?${params}`));
      const result = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(result));
      setMovies(result.items);
      if (!result.items.length) setMessage("Nessun risultato disponibile.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ricerca non riuscita.");
    }
  }

  function choose(tmdbId: number) {
    setCandidate(null);
    const parsed = chooseSchema.safeParse({ tmdbId });
    if (!parsed.success) {
      setMessage(validationMessage(parsed.error.issues[0]));
      return;
    }
    startTransition(async () => {
      try {
        const response = await fetch(api("/admin/selections/choose"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tmdbId }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(apiErrorMessage(result));
        toast.success("Film scelto");
        router.refresh();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Scelta non riuscita.");
      }
    });
  }

  return (
    <div className="space-y-3">
      <form onSubmit={searchForm.handleSubmit(search)} className="flex flex-wrap gap-2">
        <label htmlFor="admin-movie-search" className="sr-only">
          Cerca un film
        </label>
        <Input
          id="admin-movie-search"
          className="min-w-40 flex-1"
          {...searchForm.register("q")}
          placeholder="Titolo del film"
          maxLength={100}
        />
        <label htmlFor="admin-movie-runtime" className="sr-only">
          Durata massima
        </label>
        <div className="min-w-40 flex-1">
          <NativeSelect id="admin-movie-runtime" {...searchForm.register("maxRuntime")}>
            <option value="">Qualsiasi durata</option>
            {RUNTIME_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                Fino a {minutes} minuti
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={busy}>
          Cerca
        </Button>
      </form>
      {searchForm.formState.errors.q && (
        <p role="alert" className="text-destructive text-sm">
          {searchForm.formState.errors.q.message}
        </p>
      )}
      {message && (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      )}
      {movies.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {movies.map((movie) => (
            <li key={movie.tmdbId} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-32 flex-1">
                <strong>{movie.title}</strong>
                <span className="text-muted-foreground ml-2 text-sm">
                  {[movie.releaseDate?.slice(0, 4), formatRuntime(movie.runtimeMinutes)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {availabilityLabel(movie.availability)}
                </span>
              </div>
              <Button
                type="button"
                disabled={busy || movie.availability !== "ELIGIBLE"}
                onClick={() => setCandidate(movie)}
              >
                Scegli
              </Button>
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={candidate !== null} onOpenChange={(open) => !open && setCandidate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Scegliere «{candidate?.title}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Diventa il film della prossima proiezione e il gruppo lo vede subito nella Home.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Indietro</AlertDialogCancel>
            <AlertDialogAction onClick={() => candidate && choose(candidate.tmdbId)}>
              Scegli questo film
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
