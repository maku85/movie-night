"use client";

import { useState } from "react";
import { AdminCheckbox } from "@/components/admin/admin-controls";
import { Input } from "@/components/ui/input";

export type PickerProvider = { id: number; name: string; logoUrl: string | null };

const CHANNEL = /\bchannels?\b/i;

function matches(name: string, query: string) {
  return name.toLocaleLowerCase("it").includes(query.trim().toLocaleLowerCase("it"));
}

/**
 * The provider tiles with a search field. The services that were active when the page loaded come
 * first (the order does not change while ticking, so tiles do not jump); "… Channel" variants are
 * hidden until asked for, unless they are already active or the search finds them.
 */
export function ProviderPicker({
  providers,
  initiallySelected,
}: {
  providers: PickerProvider[];
  initiallySelected: number[];
}) {
  const [query, setQuery] = useState("");
  const [showChannels, setShowChannels] = useState(false);
  const active = new Set(initiallySelected);
  const searching = query.trim() !== "";

  const visible = providers
    .filter((provider) => {
      if (searching) return matches(provider.name, query);
      return showChannels || active.has(provider.id) || !CHANNEL.test(provider.name);
    })
    .toSorted(
      (a, b) =>
        Number(active.has(b.id)) - Number(active.has(a.id)) || a.name.localeCompare(b.name, "it"),
    );
  const hiddenChannels = providers.filter(
    (provider) => CHANNEL.test(provider.name) && !active.has(provider.id),
  ).length;

  return (
    <div className="space-y-3 pb-20">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label htmlFor="provider-search" className="grid gap-1.5 text-sm">
          Cerca un servizio
          <Input
            id="provider-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
        </label>
        {hiddenChannels > 0 ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showChannels}
              onChange={(event) => setShowChannels(event.target.checked)}
              className="size-5"
            />
            Mostra canali ({hiddenChannels})
          </label>
        ) : null}
      </div>
      {visible.length === 0 ? (
        <p className="text-muted-foreground text-sm" role="status">
          Nessun servizio corrisponde alla ricerca.
        </p>
      ) : (
        <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <legend className="sr-only">Servizi streaming</legend>
          {visible.map((provider) => (
            <AdminCheckbox
              key={provider.id}
              name="providerIds"
              value={provider.id}
              logoUrl={provider.logoUrl}
            >
              {provider.name}
            </AdminCheckbox>
          ))}
        </fieldset>
      )}
    </div>
  );
}
