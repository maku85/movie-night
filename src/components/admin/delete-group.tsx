"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/field";
import { useGroup } from "@/components/layout/group-context";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiErrorMessage } from "@/lib/errors";
import type { GroupDeletionSummary } from "@/services/group-service";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What is lost, in words: "4 membri, 12 serate, 38 voti e 10 proposte". */
export function lossSentence(summary: GroupDeletionSummary): string {
  const parts = [
    count(summary.members, "membro", "membri"),
    count(summary.screenings, "serata", "serate"),
    count(summary.ratings, "voto", "voti"),
    count(summary.proposals, "proposta", "proposte"),
  ];
  return `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}`;
}

/**
 * Deleting the group is for good and cannot be undone, so it asks for the name of the group to be
 * typed. The button stays off until what is typed is the name (same rule as the server's: spaces
 * around it do not count).
 */
export function DeleteGroup({ summary }: { summary: GroupDeletionSummary }) {
  const { api } = useGroup();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const matches = typed.trim() === summary.name;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!matches) return;
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch(api(""), {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ confirmName: typed }),
        });
        if (!response.ok) throw new Error(apiErrorMessage(await response.json().catch(() => null)));
        toast.success("Gruppo cancellato");
        router.replace("/");
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Cancellazione non riuscita.");
      }
    });
  }

  return (
    <>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden />
        Cancella il gruppo
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setTyped("");
            setError(null);
          }
        }}
      >
        <AlertDialogContent>
          <form onSubmit={submit} className="grid gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Cancellare «{summary.name}»?</AlertDialogTitle>
              <AlertDialogDescription>
                {lossSentence(summary)} verranno cancellati per sempre, con tutto il resto del
                gruppo: impostazioni, inviti e storico. Non si può annullare e non resta nessuna
                copia. I profili delle persone restano, e così i loro altri gruppi.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-1.5">
              <label htmlFor="confirm-name" className="text-sm font-medium">
                Per confermare, scrivi il nome del gruppo
              </label>
              <Input
                id="confirm-name"
                autoComplete="off"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
            <FormError message={error} />
            <AlertDialogFooter>
              <AlertDialogCancel type="button">Indietro</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={!matches} pending={pending}>
                Cancella il gruppo
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
