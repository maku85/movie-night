import { Film } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { requireMember } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Catalogo" };

export default async function CatalogPage() {
  await requireMember();
  return (
    <>
      <PageHeader title="Catalogo" description="Cerca un film e aggiungilo alla tua lista." />
      <EmptyState
        icon={Film}
        title="Catalogo non ancora disponibile"
        description="La ricerca film sarà attiva dopo il collegamento con TMDB."
      />
    </>
  );
}
