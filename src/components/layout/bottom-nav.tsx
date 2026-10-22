"use client";

import type { LucideIcon } from "lucide-react";
import { Clapperboard, Film, History, Home, ListVideo, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon };

const memberItems: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/catalog", label: "Catalogo", icon: Film },
  { href: "/watchlist", label: "Liste", icon: ListVideo },
  { href: "/history", label: "Storico", icon: History },
  { href: "/profile", label: "Profilo", icon: User },
];

const adminItem: NavItem = { href: "/admin", label: "Admin", icon: ShieldCheck };

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function BottomNav({ showAdmin }: { showAdmin: boolean }) {
  const pathname = usePathname();
  const items = showAdmin ? [...memberItems, adminItem] : memberItems;

  return (
    <nav
      aria-label="Navigazione principale"
      className="border-border bg-card/95 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex max-w-3xl">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-xs font-medium transition-colors",
                  "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function BrandMark() {
  return (
    <span className="text-primary inline-flex items-center gap-2 font-semibold tracking-tight">
      <Clapperboard aria-hidden className="size-5" />
      Movie Night
    </span>
  );
}
