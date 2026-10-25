"use client";

import type { LucideIcon } from "lucide-react";
import { Film, History, Home, ListVideo, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { type ReactNode, ViewTransition } from "react";

import { APP_CONTAINER } from "@/components/layout/container";
import { useGroup, useGroupPathname } from "@/components/layout/group-context";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./brand-logo";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  solid: boolean;
  /** The profile belongs to the person: its address has no group in it. */
  outsideGroup?: boolean;
};

// Admins reach /admin from the Home header and from the profile (G8), so the bar is the same for everyone.
// `solid` icons read well when filled; the film reel and the clock of History would turn into blobs.
const items: NavItem[] = [
  { href: "/", label: "Home", icon: Home, solid: true },
  { href: "/catalog", label: "Catalogo", icon: Film, solid: false },
  { href: "/watchlist", label: "Liste", icon: ListVideo, solid: false },
  { href: "/history", label: "Storico", icon: History, solid: false },
  { href: "/profile", label: "Profilo", icon: User, solid: true, outsideGroup: true },
];

/** The administration is reached from the profile (G8), so `/admin/*` lights up Profilo. */
const SECTION_PREFIXES: Record<string, readonly string[]> = {
  "/profile": ["/profile", "/admin"],
  "/history": ["/history", "/stats"],
};

function isActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }
  return (SECTION_PREFIXES[href] ?? [href]).some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Who is signed in, shown on the right of the top bar from 1024 px; phones reach both through the Profile tab. */
export type NavAccount = { name: string; isAdmin: boolean };

/** A bar at the bottom on phones, at the top from 1024 px. */
export function BottomNav({
  account,
  switcher,
}: {
  account?: NavAccount;
  /** The group switcher, shown next to the name from 1024 px (phones show it above the page). */
  switcher?: ReactNode;
}) {
  const pathname = useGroupPathname();
  const { path } = useGroup();
  const inAdmin = pathname === "/admin" || pathname.startsWith("/admin/");

  return (
    <nav
      aria-label="Navigazione principale"
      style={{ viewTransitionName: "bottom-nav" }}
      className="border-border bg-card/95 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur lg:top-0 lg:bottom-auto lg:border-t-0 lg:border-b lg:pb-0"
    >
      <div className={cn(APP_CONTAINER, "flex items-center lg:px-4")}>
        <BrandMark href={path("/")} className="mr-2 hidden lg:inline-flex" />
        {switcher ? (
          <div className="mr-4 hidden lg:block">{switcher}</div>
        ) : (
          <span className="mr-4 hidden lg:block" />
        )}
        <ul className="flex flex-1 lg:flex-none lg:gap-1">
          {items.map(({ href, label, icon: Icon, solid, outsideGroup }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href} className="flex-1 lg:flex-none">
                <Link
                  href={outsideGroup ? href : path(href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium transition-colors duration-200",
                    "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                    "lg:h-12 lg:flex-row lg:gap-2 lg:rounded-lg lg:px-4 lg:text-sm",
                    active
                      ? "text-primary lg:bg-primary/15"
                      : "text-muted-foreground hover:text-foreground",
                    // From 1024 px the top bar has its own Amministrazione link, which is the one that lights up.
                    active &&
                      inAdmin &&
                      "lg:text-muted-foreground lg:hover:text-foreground lg:bg-transparent",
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
        {account ? <AccountLinks account={account} pathname={pathname} path={path} /> : null}
      </div>
    </nav>
  );
}

function AccountLinks({
  account,
  pathname,
  path,
}: {
  account: NavAccount;
  pathname: string;
  path: (path?: string) => string;
}) {
  const link =
    "flex h-12 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors duration-200 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset";
  // Profilo already carries aria-current on /admin pages, so this link only changes its look.
  const inAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  return (
    <div className="ml-auto hidden items-center gap-1 lg:flex">
      {account.isAdmin ? (
        <Link
          href={path("/admin")}
          className={cn(
            link,
            inAdmin ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <ShieldCheck aria-hidden className="size-5" />
          Amministrazione
        </Link>
      ) : null}
      <Link href="/profile" className={cn(link, "text-foreground hover:bg-accent max-w-56")}>
        <MemberAvatar name={account.name} size="sm" />
        <span className="truncate">{account.name}</span>
      </Link>
    </div>
  );
}

/** The name and mark. A link to Home on the app bars; plain on the sign-in pages, where Home is not reachable. */
export function BrandMark({ className, href }: { className?: string; href?: string }) {
  const classes = cn(
    "text-primary inline-flex items-center gap-2 font-semibold tracking-tight",
    className,
  );
  const content = (
    <>
      <BrandLogo className="size-6" />
      Movie Night
    </>
  );
  return href ? (
    <Link href={href} className={classes}>
      {content}
    </Link>
  ) : (
    <span className={classes}>{content}</span>
  );
}
