"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { useGroup, useGroupPathname } from "@/components/layout/group-context";
import { cn } from "@/lib/utils";

const links = [
  ["/admin", "Panoramica"],
  ["/admin/settings", "Impostazioni"],
  ["/admin/providers", "Servizi"],
  ["/admin/features", "Funzioni"],
  ["/admin/members", "Membri"],
  ["/admin/invitations", "Inviti"],
  ["/admin/selections", "Proiezione"],
  ["/admin/audit", "Attività"],
] as const;

export function AdminNav() {
  const pathname = useGroupPathname();
  const { path } = useGroup();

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
  }, [pathname]);

  return (
    <div
      className={cn(
        "relative mb-4 lg:sticky lg:top-24 lg:mb-0 lg:self-start",
        // On a phone the overview below is already the menu, with each area's state.
        pathname === "/admin" && "hidden lg:block",
      )}
    >
      <nav
        ref={nav}
        aria-label="Amministrazione"
        className="relative flex gap-2 overflow-x-auto pr-8 pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pr-0 lg:pb-0"
      >
        {links.map(([href, label]) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={path(href)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-150",
                "lg:rounded-lg lg:border-transparent",
                "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                active
                  ? "border-primary bg-primary text-primary-foreground lg:bg-primary/15 lg:text-primary"
                  : "border-border hover:bg-muted lg:text-muted-foreground lg:hover:text-foreground",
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
        className="to-background pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-r from-transparent lg:hidden"
      />
    </div>
  );
}
