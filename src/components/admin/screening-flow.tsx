"use client";

import { useRouter } from "next/navigation";
import { type ComponentProps, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { DrawPanel } from "@/components/admin/draw-panel";
import { MovieChooser } from "@/components/admin/movie-chooser";
import { useGroup } from "@/components/layout/group-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiErrorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { isLocalDateTime, localDateTimeToDate } from "@/lib/scheduling/local-time";

/** The same bounds the server checks (F6-7): from 5 minutes ago to 400 days ahead. */
const PAST_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_AHEAD_MS = 400 * 24 * 60 * 60 * 1000;

type Way = "draw" | "choose";

/** Null when the date is fine, else what is wrong with it. */
function dateError(local: string, timeZone: string, now: Date): string | null {
  if (local === "") return null;
  if (!isLocalDateTime(local)) return "Inserisci una data e un’ora valide.";
  const date = localDateTimeToDate(local, timeZone).getTime();
  if (date < now.getTime() - PAST_TOLERANCE_MS) return "La data è già passata.";
  if (date > now.getTime() + MAX_AHEAD_MS)
    return "La data è troppo lontana: al massimo 400 giorni.";
  return null;
}

/**
 * The evening in two steps: first the date, then the movie, drawn or chosen by hand. Confirming
 * the date announces it to the group (the Home shows it); the draw and the choice then take it
 * from the server, so the movie step sends no date of its own. An announced date opens the page
 * on the movie step.
 */
export function ScreeningFlow({
  timeZone,
  announced,
  defaultDate,
  dateRequired,
  slotHint,
  allowDraw,
  draw,
  drawNotes = [],
}: {
  timeZone: string;
  /** The date already announced to the group, as an ISO string; null when there is none. */
  announced: string | null;
  /** What the field starts with, as a `datetime-local` value: the announced date or the usual slot. */
  defaultDate: string | null;
  /**
   * With a usual slot an evening always gets a date (the slot when none is given), so going on
   * without one would not mean "no date": the field is then required.
   */
  dateRequired: boolean;
  /** Where the offered date comes from, in words. */
  slotHint: string;
  /** False with the "admin choice" method: the movie can only be chosen by hand. */
  allowDraw: boolean;
  draw: ComponentProps<typeof DrawPanel>;
  /** What the draw will follow (an announced theme or member), shown above it. */
  drawNotes?: readonly string[];
}) {
  const router = useRouter();
  const { api } = useGroup();
  const [busy, startTransition] = useTransition();
  const [local, setLocal] = useState(defaultDate ?? "");
  const [error, setError] = useState<string | null>(null);
  /** The announced date as an ISO string; "" for "no date yet"; null while not confirmed. */
  const [confirmed, setConfirmed] = useState<string | null>(announced);
  const [way, setWay] = useState<Way>(allowDraw ? "draw" : "choose");
  const movieHeading = useRef<HTMLHeadingElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const moved = useRef(false);

  // Focus follows the step that opens, but not on the first render.
  useEffect(() => {
    if (!moved.current) return;
    if (confirmed === null) dateInput.current?.focus();
    else movieHeading.current?.focus();
  }, [confirmed]);

  function confirmDate(event: React.FormEvent) {
    event.preventDefault();
    const problem =
      local === "" && dateRequired
        ? "Scegli una data: il gruppo ha un giorno fisso."
        : dateError(local, timeZone, new Date());
    setError(problem);
    if (problem) return;
    const scheduledFor = local === "" ? "" : localDateTimeToDate(local, timeZone).toISOString();
    startTransition(async () => {
      try {
        const response = await fetch(api("/admin/screening-date"), {
          method: scheduledFor ? "PUT" : "DELETE",
          headers: { "content-type": "application/json" },
          ...(scheduledFor ? { body: JSON.stringify({ scheduledFor }) } : {}),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(apiErrorMessage(result));
        moved.current = true;
        setConfirmed(scheduledFor);
        toast.success(scheduledFor ? "Data annunciata al gruppo" : "Serata senza data");
        router.refresh();
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Data non salvata.");
      }
    });
  }

  return (
    <ol className="mt-4 space-y-5">
      <li>
        <section aria-labelledby="flow-date-heading" className="space-y-3">
          <h3 id="flow-date-heading" className="font-medium">
            1. Data della serata
          </h3>
          {confirmed === null ? (
            <form onSubmit={confirmDate} className="space-y-3" noValidate>
              <div className="grid gap-1.5 text-sm">
                <label htmlFor="flow-date">Data e ora</label>
                <Input
                  ref={dateInput}
                  id="flow-date"
                  type="datetime-local"
                  value={local}
                  onChange={(event) => setLocal(event.target.value)}
                  aria-describedby="flow-date-hint"
                  aria-invalid={error ? true : undefined}
                />
                <p id="flow-date-hint" className="text-muted-foreground text-xs">
                  {slotHint}
                </p>
              </div>
              {error ? (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              ) : null}
              <Button type="submit" disabled={busy}>
                {local === "" && !dateRequired ? "Continua senza data" : "Conferma la data"}
              </Button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm">
                {confirmed
                  ? `${formatDateTime(new Date(confirmed), timeZone)}: il gruppo la vede nella Home.`
                  : "Data da decidere: la imposti dopo con «Posticipa»."}
              </p>
              <Button type="button" variant="outline" onClick={() => setConfirmed(null)}>
                Cambia data
              </Button>
            </div>
          )}
        </section>
      </li>
      <li>
        <section aria-labelledby="flow-movie-heading" className="space-y-3">
          <h3
            id="flow-movie-heading"
            ref={movieHeading}
            tabIndex={-1}
            className={confirmed === null ? "text-muted-foreground font-medium" : "font-medium"}
          >
            2. Il film
          </h3>
          {confirmed === null ? (
            <p className="text-muted-foreground text-sm">Conferma prima la data.</p>
          ) : (
            <>
              {allowDraw ? (
                <fieldset className="grid gap-1.5">
                  <legend className="mb-1.5 text-sm">Come scegli il film</legend>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["draw", "Estrai a sorte"],
                        ["choose", "Cerca e scegli"],
                      ] as const
                    ).map(([value, label]) => (
                      <label
                        key={value}
                        className="has-focus-visible:ring-ring has-checked:border-primary has-checked:bg-primary/10 flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm has-focus-visible:ring-2"
                      >
                        <input
                          type="radio"
                          name="flow-way"
                          value={value}
                          checked={way === value}
                          onChange={() => setWay(value)}
                          className="sr-only"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              {way === "draw" && allowDraw ? (
                <>
                  {drawNotes.map((note) => (
                    <p key={note} className="text-sm">
                      {note}
                    </p>
                  ))}
                  {/* Keyed by the answers: the panel reads them only when it mounts, and a new
                      date clears them. */}
                  <DrawPanel key={(draw.initiallyAbsent ?? []).join()} {...draw} />
                </>
              ) : (
                <MovieChooser />
              )}
            </>
          )}
        </section>
      </li>
    </ol>
  );
}
