import { BrandMark } from "@/components/layout/bottom-nav";

// Every page here reads the session, so none can be prerendered at build time.
export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="animate-page-in mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div className="flex justify-center">
        <BrandMark />
      </div>
      {children}
    </main>
  );
}
