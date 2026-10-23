import { SearchX } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-12">
      <EmptyState
        icon={SearchX}
        title="Pagina non trovata"
        description="L'indirizzo che hai aperto non esiste."
        headingLevel={1}
      />
      <div className="flex justify-center">
        <Link href="/" className={buttonVariants()}>
          Torna alla home
        </Link>
      </div>
    </main>
  );
}
