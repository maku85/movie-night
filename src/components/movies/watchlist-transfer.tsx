"use client";

import { Download, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useGroup } from "@/components/layout/group-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { IMPORT_BATCH_SIZE, watchlistFileSchema } from "@/lib/validation/watchlist-file";
import type { ImportResult } from "@/services/watchlist-service";

/** "3 aggiunti, 1 già in lista, 2 non proponibili": only the counts that are not zero. */
export function importSummary(results: readonly ImportResult[]): string {
  const count = (status: ImportResult["status"]) =>
    results.filter((result) => result.status === status).length;
  const parts = [
    [count("ADDED"), "aggiunti", "aggiunto"],
    [count("ALREADY"), "già in lista", "già in lista"],
    [count("SKIPPED"), "non proponibili ora", "non proponibile ora"],
    [count("FAILED"), "non verificati", "non verificato"],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .map(([n, many, one]) => `${n} ${n === 1 ? one : many}`)
    .join(", ");
}

/**
 * Downloads the member's own proposals as a JSON file, or reads such a file and proposes its movies
 * again. The server checks each movie like any other proposal, so the file is only a list of ids.
 */
export function WatchlistTransfer() {
  const { api } = useGroup();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function importFile(file: File) {
    setError(null);
    startTransition(async () => {
      try {
        const parsed = watchlistFileSchema.safeParse(JSON.parse(await file.text()));
        if (!parsed.success) {
          throw new Error("Il file non è una lista esportata da Movie Night.");
        }
        const ids = [...new Set(parsed.data.movies.map((movie) => movie.tmdbId))];
        if (ids.length === 0) {
          throw new Error("Il file non contiene film.");
        }
        const results: ImportResult[] = [];
        for (let i = 0; i < ids.length; i += IMPORT_BATCH_SIZE) {
          const response = await fetch(api("/watchlist/import"), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tmdbIds: ids.slice(i, i + IMPORT_BATCH_SIZE) }),
          });
          const body = await response.json().catch(() => null);
          if (!response.ok) {
            // Batches already sent stay in the list: say so instead of hiding them.
            router.refresh();
            throw new Error(apiErrorMessage(body));
          }
          results.push(...(body.results as ImportResult[]));
        }
        toast.success(importSummary(results));
        router.refresh();
      } catch (caught) {
        setError(
          caught instanceof SyntaxError
            ? "Il file non è una lista esportata da Movie Night."
            : caught instanceof Error
              ? caught.message
              : "Importazione non riuscita.",
        );
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  return (
    <div className="mb-4 space-y-2">
      <div className="flex flex-wrap gap-2">
        <a
          href={api("/watchlist/export")}
          download
          className={cn(buttonVariants({ variant: "outline" }), "whitespace-normal")}
        >
          <Download aria-hidden />
          Esporta la lista
        </a>
        <Button
          type="button"
          variant="outline"
          className="whitespace-normal"
          pending={pending}
          onClick={() => input.current?.click()}
        >
          <Upload aria-hidden />
          Importa una lista
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-label="File della lista da importare"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) importFile(file);
          }}
        />
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
