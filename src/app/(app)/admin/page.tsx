import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { requireAdmin } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Amministrazione" };

export default async function AdminPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Amministrazione" />
      <EmptyState
        icon={ShieldCheck}
        title="Area amministrazione"
        description="Qui gestirai membri, inviti e impostazioni del gruppo."
      />
    </>
  );
}
