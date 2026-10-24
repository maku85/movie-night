"use client";

import { type FieldValues, useFormContext, useWatch } from "react-hook-form";
import { AdminAction } from "@/components/admin/admin-controls";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { Theme } from "@/lib/validation/features";

type Genre = { id: number; name: string };

const DECADES = Array.from({ length: 11 }, (_, index) => 2020 - index * 10);
const MAX_GENRES = 5;

function ThemeFields({ genres }: { genres: readonly Genre[] }) {
  const { register, setValue, control } = useFormContext<FieldValues>();
  const selected = useWatch({ control, name: "genres" });
  const selectedIds = new Set(
    (Array.isArray(selected) ? (selected as Genre[]) : []).map((genre) => genre.id),
  );
  const optionalNumber = (value: string) => (value === "" ? undefined : Number(value));

  function toggle(genre: Genre, checked: boolean) {
    const current = Array.isArray(selected) ? (selected as Genre[]) : [];
    const next = checked
      ? [...current, genre]
      : current.filter((candidate) => candidate.id !== genre.id);
    setValue("genres", next.length > 0 ? next : undefined, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  return (
    <>
      <label htmlFor="theme-name" className="grid gap-1.5 text-sm">
        Nome (facoltativo)
        <Input
          id="theme-name"
          maxLength={60}
          placeholder="Notte horror"
          {...register("name", { setValueAs: (value: string) => value.trim() || undefined })}
        />
      </label>
      {genres.length > 0 ? (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm">Generi (se ne scegli più d’uno basta uno)</legend>
          <div className="flex flex-wrap gap-2">
            {genres.map((genre) => {
              const checked = selectedIds.has(genre.id);
              return (
                <label
                  key={genre.id}
                  className="has-focus-visible:ring-ring has-checked:border-primary has-checked:bg-primary/10 flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm has-focus-visible:ring-2"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && selectedIds.size >= MAX_GENRES}
                    onChange={(event) => toggle(genre, event.target.checked)}
                    className="sr-only"
                  />
                  {genre.name}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <label htmlFor="theme-decade" className="grid gap-1.5 text-sm">
        Decennio di uscita
        <NativeSelect
          id="theme-decade"
          defaultValue=""
          {...register("decade", { setValueAs: optionalNumber })}
        >
          <option value="">Qualsiasi</option>
          {DECADES.map((decade) => (
            <option key={decade} value={decade}>
              {decade}–{decade + 9}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label htmlFor="theme-runtime" className="grid gap-1.5 text-sm">
        Durata massima in minuti
        <Input
          id="theme-runtime"
          type="number"
          inputMode="numeric"
          min={30}
          max={600}
          placeholder="Nessun limite"
          {...register("maxRuntime", { setValueAs: optionalNumber })}
        />
      </label>
    </>
  );
}

/** Announces a theme for the next evening, or replaces the one announced. */
export function ThemeForm({
  genres,
  current,
}: {
  genres: readonly Genre[];
  current: Theme | null;
}) {
  return (
    <AdminAction
      endpoint="/api/admin/theme"
      method="PUT"
      label={current ? "Cambia il tema" : "Annuncia il tema"}
      success="Tema annunciato"
      confirmText="Il tema viene mostrato a tutto il gruppo e l’estrazione sceglierà solo tra i film che lo rispettano."
    >
      <ThemeFields genres={genres} />
    </AdminAction>
  );
}
