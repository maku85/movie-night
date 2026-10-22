import { User } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Profilo" };

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="Profilo" />
      <EmptyState
        icon={User}
        title="Accesso non ancora configurato"
        description="Il tuo profilo sarà disponibile dopo l'integrazione dell'accesso."
      />
    </>
  );
}
