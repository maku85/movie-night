"use client";

import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
import { Button } from "@/components/ui/button";
import { useReportError } from "@/lib/monitoring/use-report-error";

export default function ErrorBoundary({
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
        title="Qualcosa è andato storto"
        description="Non è stato possibile caricare la pagina. Riprova tra qualche istante."
        headingLevel={1}
      />
      <div className="flex justify-center">
        <Button onClick={reset}>Riprova</Button>
      </div>
    </div>
  );
}
