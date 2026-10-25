"use client";

import { LogOut } from "lucide-react";
import { useState, useTransition } from "react";
import { FormError } from "@/components/forms/field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { leaveGroupAction } from "./actions";

export function LeaveGroupButton({ slug, groupName }: { slug: string; groupName: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <LogOut aria-hidden />
        Esci dal gruppo
        <span className="sr-only"> {groupName}</span>
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Uscire da «{groupName}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Le tue proposte in questo gruppo vengono eliminate. Gli altri tuoi gruppi non
              cambiano. Per rientrare servirà un nuovo invito.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormError message={error} />
          <AlertDialogFooter>
            <AlertDialogCancel>Indietro</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                // Stay open to show a refusal; a success leaves the page.
                event.preventDefault();
                setError(null);
                startTransition(async () => {
                  const result = await leaveGroupAction(slug);
                  if (result?.error) {
                    setError(result.error);
                  }
                });
              }}
            >
              Esci dal gruppo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
