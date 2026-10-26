import type { ReactNode } from "react";
import { BottomNav, type NavAccount } from "@/components/layout/bottom-nav";
import { APP_CONTAINER } from "@/components/layout/container";
import { GroupProvider } from "@/components/layout/group-context";
import { GroupSwitcher } from "@/components/layout/group-switcher";
import { PageShell } from "@/components/layout/page-shell";
import { TmdbFooter } from "@/components/movies/tmdb-footer";
import { Toaster } from "@/components/ui/sonner";

/** The frame of every signed-in page: skip link, navigation of the group, footer and toasts. */
export function AppChrome({
  slug,
  account,
  switcher,
  children,
}: {
  slug: string;
  account: NavAccount;
  /** Set for people in more than one group: the name of this one, opening the others. */
  switcher: { groupName: string; canCreate: boolean } | null;
  children: ReactNode;
}) {
  const groupSwitcher = switcher ? <GroupSwitcher {...switcher} /> : null;
  return (
    <GroupProvider slug={slug}>
      <a
        href="#main"
        className="bg-background text-foreground focus-visible:ring-ring sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-2"
      >
        Salta al contenuto
      </a>
      {/* First in the DOM so the keyboard order matches the top bar on desktop; the skip link covers mobile. */}
      <BottomNav account={account} switcher={groupSwitcher} />
      {switcher ? (
        <div className={`${APP_CONTAINER} px-4 pt-2 lg:hidden`}>
          <GroupSwitcher {...switcher} className="-ml-3" />
        </div>
      ) : null}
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

/** What the frame needs to know about the person's access to the group it shows. */
export function chromeProps(access: {
  slug: string;
  groupName: string;
  role: "ADMIN" | "MEMBER";
  groupCount: number;
  adminGroupCount: number;
  profile: { displayName: string; avatarColor?: string | null; avatarCreature?: string | null };
}) {
  return {
    slug: access.slug,
    account: {
      name: access.profile.displayName,
      avatarColor: access.profile.avatarColor,
      avatarCreature: access.profile.avatarCreature,
      isAdmin: access.role === "ADMIN",
    },
    // One group needs no switcher: the bar stays as it always was.
    switcher:
      access.groupCount > 1
        ? { groupName: access.groupName, canCreate: access.adminGroupCount > 0 }
        : null,
  };
}
