import { ListVideo } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { requireMember } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Liste" };

export default async function WatchlistPage() {
  await requireMember();
  return (
    <>
      <PageHeader title="Liste" description="I film che proponi e quelli proposti dal gruppo." />
      <EmptyState
        icon={ListVideo}
        title="Nessun film proposto"
        description="Aggiungi un film dal catalogo per vederlo qui."
      />
    </>
  );
}
