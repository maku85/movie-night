"use client";

import type { LucideIcon } from "lucide-react";
import { Clapperboard, Film, History, Home, ListVideo, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ViewTransition } from "react";

import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon; solid: boolean };

// Admins reach /admin from the Home header and from the profile (G8), so the bar is the same for everyone.
// `solid` icons read well when filled; the film reel and the clock of History would turn into blobs.
const items: NavItem[] = [
  { href: "/", label: "Home", icon: Home, solid: true },
  { href: "/catalog", label: "Catalogo", icon: Film, solid: false },
  { href: "/watchlist", label: "Liste", icon: ListVideo, solid: false },
  { href: "/history", label: "Storico", icon: History, solid: false },
  { href: "/profile", label: "Profilo", icon: User, solid: true },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** A bar at the bottom on phones, at the top from 1024 px. */
export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navigazione principale"
      style={{ viewTransitionName: "bottom-nav" }}
      className="border-border bg-card/95 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur lg:top-0 lg:bottom-auto lg:border-t-0 lg:border-b lg:pb-0"
    >
      <div className="mx-auto flex max-w-5xl items-center lg:px-4">
        <BrandMark className="mr-6 hidden lg:inline-flex" />
        <ul className="flex flex-1 lg:flex-none lg:gap-1">
          {items.map(({ href, label, icon: Icon, solid }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href} className="flex-1 lg:flex-none">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium transition-colors duration-200",
                    "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                    "lg:h-12 lg:flex-row lg:gap-2 lg:rounded-lg lg:px-4 lg:text-sm",
                    active
                      ? "text-primary lg:bg-primary/15"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="relative flex h-8 w-14 items-center justify-center lg:h-auto lg:w-auto">
                    {/* One pill exists at a time: it slides from the old tab to the new one. */}
                    {active ? (
                      <ViewTransition name="nav-pill" share="nav-pill" default="none">
                        <span
                          aria-hidden
                          className="bg-primary/15 absolute inset-0 rounded-full lg:hidden"
                        />
                      </ViewTransition>
                    ) : null}
                    <Icon
                      aria-hidden
                      className={cn(
                        "relative size-5 transition-[fill] duration-200",
                        active && solid && "fill-current",
                        active && !solid && "stroke-[2.5]",
                      )}
                    />
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "text-primary inline-flex items-center gap-2 font-semibold tracking-tight",
        className,
      )}
    >
      <Clapperboard aria-hidden className="size-5" />
      Movie Night
    </span>
  );
}
