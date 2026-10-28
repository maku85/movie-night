"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/layout/empty-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { useReportError } from "@/lib/monitoring/use-report-error";

/** Shown when a sign-in, setup or invitation page fails, instead of the framework's bare error page. */
export default function AuthError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useReportError(error);
  return (
    <div className="space-y-4">
      <EmptyState
        icon={TriangleAlert}
        headingLevel={1}
        title="Qualcosa è andato storto"
        description="Non è stato possibile aprire la pagina. Riprova tra qualche istante."
      />
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Riprova</Button>
        <Link href="/login" className={buttonVariants({ variant: "outline" })}>
          Vai all'accesso
        </Link>
      </div>
    </div>
  );
}
