import type { Metadata } from "next";
import { AdminAction, AdminSwitch } from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { actorOf, requireAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { FEATURE_INFO, FEATURES } from "@/lib/features";
import { getFeatureStates } from "@/services/feature-service";

export const metadata: Metadata = { title: "Funzioni · Amministrazione" };

export default async function AdminFeaturesPage() {
  const access = await requireAdmin();
  const states = await getFeatureStates(getDb(), actorOf(access));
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
                endpoint={`/api/admin/features/${feature}`}
                method="PATCH"
                label={`Salva: ${info.label}`}
                success="Funzione salvata"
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
              </AdminAction>
            </Card>
          );
        })}
      </div>
    </>
  );
}
