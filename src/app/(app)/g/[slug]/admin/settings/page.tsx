import type { Metadata } from "next";
import {
  AdminAction,
  AdminInput,
  AdminSelect,
  AdminSwitch,
} from "@/components/admin/admin-controls";
import { DeleteGroup } from "@/components/admin/delete-group";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { actorOf, requireGroupAdmin } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { WEEKDAYS } from "@/lib/format";
import { COUNTRIES, TIME_ZONES } from "@/lib/regions";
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
        description="Il nome del gruppo, come si sceglie il film, quando si guarda e dove."
      />
      <Card className="mb-5 p-5">
        <h2 className="text-section mb-4">Nome del gruppo</h2>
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
        <h2 className="text-section mb-4">Scelta del film e serata</h2>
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
                label={`Ora abituale (${settings.timezone})`}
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
      <Card className="mt-5 p-5">
        <h2 className="text-section mb-1">Paese e fuso orario</h2>
        <p className="text-muted-foreground mb-4 text-sm">
          Il paese decide quali servizi streaming e quali cataloghi vede il gruppo; il fuso, a che
          ora cadono le serate.
        </p>
        <AdminAction
          endpoint="/admin/settings"
          method="PATCH"
          label="Salva paese e fuso"
          success="Paese e fuso salvati"
          confirmText="Se cambi paese, i servizi streaming che lì non esistono vengono tolti dal gruppo."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminSelect
              name="countryCode"
              label="Paese"
              defaultValue={settings.countryCode}
              options={COUNTRIES.map(([code, name]) => [code, name])}
            />
            <AdminSelect
              name="timezone"
              label="Fuso orario"
              defaultValue={settings.timezone}
              options={TIME_ZONES.map((zone) => [zone, zone.replaceAll("_", " ")])}
            />
          </div>
        </AdminAction>
      </Card>
      <Card className="border-destructive/40 mt-5 p-5">
        <h2 className="text-section mb-1">Cancella il gruppo</h2>
        <p className="text-muted-foreground mb-4 text-sm">
          Cancella il gruppo e tutto ciò che contiene. Non si può annullare.
        </p>
        <DeleteGroup summary={deletion} />
      </Card>
    </>
  );
}
