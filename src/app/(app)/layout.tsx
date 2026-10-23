import { BottomNav } from "@/components/layout/bottom-nav";
import { APP_CONTAINER } from "@/components/layout/container";
import { PageShell } from "@/components/layout/page-shell";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { Toaster } from "@/components/ui/sonner";
import { requireMember } from "@/lib/auth/guards";

// Every page here reads the session, so none can be prerendered at build time.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const access = await requireMember();
  return (
    <>
      <a
        href="#main"
        className="bg-background text-foreground focus-visible:ring-ring sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-2"
      >
        Salta al contenuto
      </a>
      {/* First in the DOM so the keyboard order matches the top bar on desktop; the skip link covers mobile. */}
      <BottomNav account={{ name: access.profile.displayName, isAdmin: access.role === "ADMIN" }} />
      <PageShell>{children}</PageShell>
      {/* After the flex-1 main, so it sits at the foot of a short page; the padding clears the bottom bar. */}
      <footer className={`${APP_CONTAINER} px-4 pt-10 pb-28 lg:pb-12`}>
        <TmdbAttribution />
      </footer>
      {/* Above the bottom bar on phones (64 px plus the safe area), so a toast never covers a tab. */}
      <Toaster
        position="bottom-center"
        mobileOffset={{ bottom: "calc(5rem + env(safe-area-inset-bottom))" }}
      />
    </>
  );
}
