"use client";

import { TriangleAlert } from "lucide-react";

import { EmptyState } from "@/components/layout/empty-state";
import { Button } from "@/components/ui/button";

export default function ErrorBoundary({ reset }: { error: Error; reset: () => void }) {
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
