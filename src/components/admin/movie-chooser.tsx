"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { type Resolver, type ResolverResult, useForm } from "react-hook-form";
import { toast } from "sonner";
import { useGroup } from "@/components/layout/group-context";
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
import { apiErrorMessage } from "@/lib/errors";
import { isLocalDateTime, localDateTimeToDate } from "@/lib/scheduling/local-time";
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

type Movie = { tmdbId: number; title: string; releaseDate: string | null; availability: string };

export function MovieChooser() {
  const router = useRouter();
  const { api } = useGroup();
  const [movies, setMovies] = useState<Movie[]>([]);
  const searchResolver: Resolver<{ q: string }> = async (values) => {
    const parsed = catalogQuerySchema.safeParse({ q: values.q.trim(), page: 1 });
    if (parsed.success && parsed.data.q) {
      const result: ResolverResult<{ q: string }> = { values, errors: {} };
      return result;
    }
    return { values: {}, errors: { q: { type: "zod", message: "Inserisci un titolo valido." } } };
  };
  const searchForm = useForm<{ q: string }>({
    defaultValues: { q: "" },
    resolver: searchResolver,
  });
  const choice = useForm<{ tmdbId: number; scheduledFor?: string }>({
    resolver: async (values) => {
      const parsed = chooseSchema.safeParse(values);
      return parsed.success
        ? { values, errors: {} }
        : {
            values: {},
            errors: Object.fromEntries(
              parsed.error.issues.map((issue) => [
                String(issue.path[0]),
                { type: "zod", message: validationMessage(issue) },
              ]),
            ),
          };
    },
  });
  const [message, setMessage] = useState("");
  const [candidate, setCandidate] = useState<Movie | null>(null);
  const [busy, startTransition] = useTransition();

  async function search(values: { q: string }) {
    setMessage("");
    const params = new URLSearchParams({ q: values.q.trim(), page: "1" });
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
    choice.setValue("tmdbId", tmdbId);
    void choice.handleSubmit((input) => {
      startTransition(async () => {
        try {
          const response = await fetch(api("/admin/selections/choose"), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(apiErrorMessage(result));
          toast.success("Film scelto");
          router.refresh();
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Scelta non riuscita.");
        }
      });
    })();
  }

  return (
    <div className="space-y-3">
      <form onSubmit={searchForm.handleSubmit(search)} className="flex gap-2">
        <label htmlFor="admin-movie-search" className="sr-only">
          Cerca un film
        </label>
        <Input
          id="admin-movie-search"
          {...searchForm.register("q")}
          placeholder="Titolo del film"
          required
          maxLength={100}
        />
        <Button type="submit" disabled={busy}>
          Cerca
        </Button>
      </form>
      {searchForm.formState.errors.q && (
        <p role="alert" className="text-destructive text-sm">
          {searchForm.formState.errors.q.message}
        </p>
      )}
      <label htmlFor="admin-screening-date" className="grid gap-1 text-sm">
        Data e ora (facoltative)
        <Input
          id="admin-screening-date"
          aria-label="Data e ora della proiezione"
          type="datetime-local"
          {...choice.register("scheduledFor", {
            setValueAs: (value: string) =>
              value && isLocalDateTime(value)
                ? localDateTimeToDate(value, "Europe/Rome").toISOString()
                : value || undefined,
          })}
        />
      </label>
      {Object.entries(choice.formState.errors).map(([field, error]) => (
        <p key={field} role="alert" className="text-destructive text-sm">
          {error?.message}
        </p>
      ))}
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
                  {movie.releaseDate?.slice(0, 4)}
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
