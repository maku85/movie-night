import { Clapperboard } from "lucide-react";
import { BrandMark } from "@/components/layout/bottom-nav";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { requireMember } from "@/lib/auth/guards";

export default async function HomePage() {
  await requireMember();
  return (
    <>
      <div className="mb-4">
        <BrandMark />
      </div>
      <PageHeader title="Film della settimana" description="Scelto dal gruppo." />
      <EmptyState
        icon={Clapperboard}
        title="Nessun film selezionato"
        description="Quando un amministratore estrarrà un film, lo troverai qui."
      />
    </>
  );
}
