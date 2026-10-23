import { History } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { requireMember } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Storico" };

export default async function HistoryPage() {
  await requireMember();
  return (
    <>
      <PageHeader title="Storico" description="I film che avete già guardato insieme." />
      <EmptyState
        icon={History}
        title="Ancora nessun film guardato"
        description="Dopo la prima serata, il film comparirà qui."
      />
    </>
  );
}
