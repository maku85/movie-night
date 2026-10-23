import { BottomNav } from "@/components/layout/bottom-nav";
import { requireMember } from "@/lib/auth/guards";

// Every page here reads the session, so none can be prerendered at build time.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const access = await requireMember();
  return (
    <>
      <main className="animate-page-in mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-28">
        {children}
      </main>
      <BottomNav showAdmin={access.role === "ADMIN"} />
    </>
  );
}
