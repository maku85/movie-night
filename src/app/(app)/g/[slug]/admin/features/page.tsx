import type { Metadata } from "next";
import { AdminAction, AdminSegmented, AdminSwitch } from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { actorOf, requireGroupAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { FEATURE_INFO, FEATURES } from "@/lib/features";
import { DEFAULT_VARIETY, varietyConfigSchema } from "@/lib/validation/features";
import { getFeatureStates } from "@/services/feature-service";

export const metadata: Metadata = { title: "Funzioni · Amministrazione" };

export default async function AdminFeaturesPage({ params }: PageProps<"/g/[slug]/admin/features">) {
  const { slug } = await params;
  const access = await requireGroupAdmin(slug);
  const states = await getFeatureStates(getDb(), actorOf(access));
  const variety = varietyConfigSchema.safeParse(states.VARIETY.config);
  const varietyConfig = variety.success ? variety.data : DEFAULT_VARIETY;
  return (
    <>
      <PageHeader
        title="Funzioni"
        description="Funzioni facoltative, tutte spente finché non le attivi. Spegnerle non cancella i dati."
      />
      <AdminNav />
      <div className="grid gap-5">
        {FEATURES.map((feature) => {
          const info = FEATURE_INFO[feature];
          const requires = info.requires.map((other) => FEATURE_INFO[other].label);
          return (
            <Card key={feature} className="p-5">
              <AdminAction
                endpoint={`/admin/features/${feature}`}
                method="PATCH"
                label={`Salva: ${info.label}`}
                success="Funzione salvata"
                // A lone switch saves when moved; the options of VARIETY need the button.
                autoSubmit={feature !== "VARIETY"}
              >
                <AdminSwitch
                  name="enabled"
                  label={info.label}
                  hint={
                    requires.length > 0
                      ? `${info.description} Richiede: ${requires.join(", ")}.`
                      : info.description
                  }
                  defaultChecked={states[feature].enabled}
                />
                {feature === "VARIETY" ? (
                  <div className="mt-4 grid gap-4">
                    <AdminSegmented
                      name="config.recentCount"
                      label="Quante serate recenti contano"
                      options={[1, 2, 3, 4, 5].map((n) => [n, String(n)])}
                      defaultValue={varietyConfig.recentCount}
                    />
                    <AdminSegmented
                      name="config.factor"
                      label="Quanto più probabili diventano gli altri generi"
                      options={[2, 3, 4].map((n) => [n, `×${n}`])}
                      defaultValue={varietyConfig.factor}
                    />
                  </div>
                ) : null}
              </AdminAction>
            </Card>
          );
        })}
      </div>
    </>
  );
}
