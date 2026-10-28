"use client";

import { useReportError } from "@/lib/monitoring/use-report-error";
import "./globals.css";

/**
 * Last resort: replaces the whole page when the root layout itself fails, so it carries its own
 * html and body and must not depend on anything the layout provides.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useReportError(error);
  return (
    <html lang="it" className="dark h-full antialiased">
      <body className="flex min-h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <main className="space-y-4">
          <h1 className="text-xl font-semibold">Qualcosa è andato storto</h1>
          <p className="text-muted-foreground mx-auto max-w-sm text-sm">
            Non è stato possibile caricare l'app. Riprova tra qualche istante.
          </p>
          <button
            type="button"
            onClick={reset}
            className="bg-primary text-primary-foreground focus-visible:ring-ring inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
          >
            Riprova
          </button>
        </main>
      </body>
    </html>
  );
}
