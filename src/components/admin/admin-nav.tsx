"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

const links = [
  ["/admin", "Panoramica"],
  ["/admin/settings", "Impostazioni"],
  ["/admin/providers", "Servizi"],
  ["/admin/members", "Membri"],
  ["/admin/invitations", "Inviti"],
  ["/admin/selections", "Proiezione"],
  ["/admin/audit", "Attività"],
] as const;

export function AdminNav() {
  const pathname = usePathname();
  // /admin/screening renders the same page as /admin/selections.
  const current = pathname === "/admin/screening" ? "/admin/selections" : pathname;

  const nav = useRef<HTMLElement>(null);

  // On a phone the active pill can sit past the right edge: bring it to the middle of the row.
  // Scrolls the row only, never the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the active page changes.
  useEffect(() => {
    const row = nav.current;
    const link = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && link) {
      row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
    }
  }, [current]);

  return (
    <div className="relative mb-4">
      <nav
        ref={nav}
        aria-label="Amministrazione"
        className="relative flex gap-2 overflow-x-auto pr-8 pb-1"
      >
        {links.map(([href, label]) => {
          const active = current === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-150",
                "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border hover:bg-muted",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      {/* Hints that the row scrolls sideways. */}
      <div
        aria-hidden
        className="to-background pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-r from-transparent"
      />
    </div>
  );
}
