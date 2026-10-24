import type { ReactNode } from "react";
import { BottomNav, type NavAccount } from "@/components/layout/bottom-nav";
import { GroupProvider } from "@/components/layout/group-context";
import { PageShell } from "@/components/layout/page-shell";
import { TmdbFooter } from "@/components/movies/tmdb-footer";
import { Toaster } from "@/components/ui/sonner";

/** The frame of every signed-in page: skip link, navigation of the group, footer and toasts. */
export function AppChrome({
  slug,
  account,
  children,
}: {
  slug: string;
  account: NavAccount;
  children: ReactNode;
}) {
  return (
    <GroupProvider slug={slug}>
      <a
        href="#main"
        className="bg-background text-foreground focus-visible:ring-ring sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-2"
      >
        Salta al contenuto
      </a>
      {/* First in the DOM so the keyboard order matches the top bar on desktop; the skip link covers mobile. */}
      <BottomNav account={account} />
      <PageShell>{children}</PageShell>
      {/* After the flex-1 main, so it sits at the foot of a short page; the padding clears the bottom bar. */}
      <TmdbFooter />
      {/* Above the bottom bar on phones (64 px plus the safe area), so a toast never covers a tab. */}
      <Toaster
        position="bottom-center"
        mobileOffset={{ bottom: "calc(5rem + env(safe-area-inset-bottom))" }}
      />
    </GroupProvider>
  );
}
