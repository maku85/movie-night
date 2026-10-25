"use client";

import { ChevronsUpDown, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useGroup } from "@/components/layout/group-context";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { memberCountLabel } from "@/lib/format";
import { groupPath } from "@/lib/group-path";
import { cn } from "@/lib/utils";

type Entry = { slug: string; groupName: string; role: "ADMIN" | "MEMBER"; members: number };

/**
 * Shows the group the page is in and opens the list of the others. The list is asked for when the
 * panel opens, not with the page, so a page costs no query for it. Only shown to people with more
 * than one group.
 */
export function GroupSwitcher({
  groupName,
  canCreate,
  className,
}: {
  groupName: string;
  canCreate: boolean;
  className?: string;
}) {
  const { slug } = useGroup();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);

  async function load() {
    setFailed(false);
    try {
      const response = await fetch("/api/me");
      const body = await response.json();
      if (!response.ok) throw new Error("load failed");
      setEntries(body.memberships as Entry[]);
    } catch {
      setFailed(true);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <DialogTrigger
        className={cn(
          "text-foreground hover:bg-accent focus-visible:ring-ring inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg px-3 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none",
          className,
        )}
        aria-label={`Gruppo: ${groupName}. Cambia gruppo`}
      >
        <span className="min-w-0 text-left [overflow-wrap:anywhere]">{groupName}</span>
        <ChevronsUpDown aria-hidden className="text-muted-foreground size-4 shrink-0" />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>I tuoi gruppi</DialogTitle>
          <DialogDescription>Scegli il gruppo in cui vuoi entrare.</DialogDescription>
        </DialogHeader>
        {failed ? (
          <p role="alert" className="text-destructive text-sm">
            Non è stato possibile caricare i gruppi.{" "}
            <button type="button" className="underline underline-offset-4" onClick={load}>
              Riprova
            </button>
          </p>
        ) : entries === null ? (
          <p role="status" className="text-muted-foreground text-sm">
            Caricamento…
          </p>
        ) : (
          <ul className="grid gap-1">
            {entries.map((entry) => (
              <li key={entry.slug}>
                {/* No prefetch: a prefetch would open the group in the background. */}
                <Link
                  href={groupPath(entry.slug)}
                  prefetch={false}
                  aria-current={entry.slug === slug ? "true" : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "hover:bg-accent focus-visible:ring-ring flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none",
                    entry.slug === slug && "bg-primary/10 font-medium",
                  )}
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">{entry.groupName}</span>
                  {/* Role and size tell apart two groups that share a name. */}
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Badge variant="secondary">
                      {entry.role === "ADMIN" ? "Amministratore" : "Membro"}
                    </Badge>
                    <span className="text-muted-foreground text-xs">
                      {memberCountLabel(entry.members)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Link
            href="/groups"
            prefetch={false}
            onClick={() => setOpen(false)}
            className={buttonVariants({ variant: "outline" })}
          >
            Tutti i gruppi
          </Link>
          {canCreate ? (
            <Link
              href="/groups/new"
              prefetch={false}
              onClick={() => setOpen(false)}
              className={buttonVariants({ variant: "outline" })}
            >
              <Plus aria-hidden />
              Crea un gruppo
            </Link>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
