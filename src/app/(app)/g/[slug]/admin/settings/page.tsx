import type { Metadata } from "next";
import {
  AdminAction,
  AdminInput,
  AdminSelect,
  AdminSwitch,
} from "@/components/admin/admin-controls";
import { AdminNav } from "@/components/admin/admin-nav";
import { DeleteGroup } from "@/components/admin/delete-group";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { actorOf, requireGroupAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { WEEKDAYS } from "@/lib/format";
import { getGroupDeletionSummary } from "@/services/group-service";
import { getSettings } from "@/services/settings-service";

export const metadata: Metadata = { title: "Impostazioni · Amministrazione" };

export default async function AdminSettingsPage({ params }: PageProps<"/g/[slug]/admin/settings">) {
  const { slug } = await params;
  const access = await requireGroupAdmin(slug);
  const settings = await getSettings(getDb(), actorOf(access));
  const deletion = await getGroupDeletionSummary(getDb(), actorOf(access));
  return (
    <>
      <PageHeader
        title="Impostazioni"
        description="Il nome del gruppo, come si sceglie il film e quando si guarda."
      />
      <AdminNav />
      <Card className="mb-5 p-5">
        <h2 className="mb-4 font-semibold">Nome del gruppo</h2>
        <AdminAction
          endpoint="/admin/group"
          method="PATCH"
          label="Salva il nome"
          success="Nome del gruppo salvato"
        >
          <AdminInput name="name" label="Come lo vedono i membri" defaultValue={access.groupName} />
        </AdminAction>
      </Card>
      <Card className="p-5">
        <AdminAction
          endpoint="/admin/settings"
          method="PATCH"
          label="Salva impostazioni"
          success="Impostazioni salvate"
        >
          <AdminSelect
            name="selectionMethod"
            label="Metodo di selezione"
            defaultValue={settings.selectionMethod}
            options={[
              ["WEIGHTED", "Estrazione ponderata"],
              ["UNIFORM", "Estrazione uniforme"],
              ["ADMIN_CHOICE", "Scelta diretta dell’admin"],
            ]}
          />
          <AdminSwitch
            name="includeRentals"
            label="Includi noleggio e acquisto"
            hint="Conta come disponibile anche un film che si può solo noleggiare o comprare."
            defaultChecked={settings.includeRentals}
          />
          <fieldset className="grid gap-3">
            <legend className="mb-1 text-sm font-medium">Serata abituale</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdminSelect
                name="screeningDayOfWeek"
                label="Giorno abituale"
                defaultValue={
                  settings.screeningDayOfWeek ? String(settings.screeningDayOfWeek) : "none"
                }
                options={[
                  ["none", "Nessun giorno fisso"],
                  ...WEEKDAYS.map((day, index) => [String(index + 1), day] as [string, string]),
                ]}
              />
              <AdminInput
                name="screeningTime"
                label="Ora abituale (Europe/Rome)"
                type="time"
                defaultValue={settings.screeningTime ?? ""}
              />
            </div>
            <p className="text-muted-foreground text-sm">
              Giorno e ora vanno impostati insieme. Lascia entrambi vuoti per non proporre una data.
            </p>
          </fieldset>
        </AdminAction>
      </Card>
      <Card className="border-destructive/40 mt-5 p-5">
        <h2 className="mb-1 font-semibold">Cancella il gruppo</h2>
        <p className="text-muted-foreground mb-4 text-sm">
          Cancella il gruppo e tutto ciò che contiene. Non si può annullare.
        </p>
        <DeleteGroup summary={deletion} />
      </Card>
    </>
  );
}
