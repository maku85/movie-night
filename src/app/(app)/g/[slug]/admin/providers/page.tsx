import type { Metadata } from "next";
import { AdminAction } from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { ProviderPicker } from "@/components/admin/provider-picker";
import { PageHeader } from "@/components/layout/page-header";
import { requireGroupAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { imageUrl } from "@/lib/tmdb/images";
import { getTmdbClient } from "@/lib/tmdb/server";
import { loadGroupContext } from "@/services/group-context-service";

export const metadata: Metadata = { title: "Servizi streaming · Amministrazione" };

export default async function AdminProvidersPage({
  params,
}: PageProps<"/g/[slug]/admin/providers">) {
  const { slug } = await params;
  const access = await requireGroupAdmin(slug);
  const context = await loadGroupContext(getDb(), access.groupId);
  let providers: Awaited<ReturnType<ReturnType<typeof getTmdbClient>["getAvailableProviders"]>> =
    [];
  let unavailable = false;
  try {
    providers = await getTmdbClient().getAvailableProviders(context.region);
  } catch {
    unavailable = true;
  }
  const selected = new Set(context.providerIds);
  return (
    <>
      <PageHeader
        title="Servizi streaming"
        description="I servizi su cui il gruppo guarda i film."
      />
      <AdminNav />
      <p className="text-muted-foreground mb-4 text-sm">
        Catalogo TMDB per {context.region}. Seleziona almeno un servizio. I cataloghi “Netflix con
        pubblicità” e “Amazon Video” (noleggio/acquisto) sono distinti dai rispettivi servizi
        streaming.
      </p>
      {unavailable ? (
        <p role="alert">Catalogo provider temporaneamente non raggiungibile. Riprova più tardi.</p>
      ) : (
        <AdminAction
          endpoint="/admin/providers"
          method="PUT"
          label="Salva servizi"
          success="Servizi salvati"
          payload={{ providerIds: Array.from(selected) }}
          stickySubmit
        >
          <ProviderPicker
            providers={providers.map((provider) => ({
              id: provider.id,
              name: provider.name,
              logoUrl: imageUrl(provider.logoPath, "w92"),
            }))}
            initiallySelected={Array.from(selected)}
          />
          <p className="text-muted-foreground text-xs">
            {selected.size} servizi attualmente attivi. Tocca un servizio per sceglierlo o
            toglierlo, poi salva.
          </p>
        </AdminAction>
      )}
    </>
  );
}
