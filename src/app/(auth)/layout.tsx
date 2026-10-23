import { BrandMark } from "@/components/layout/bottom-nav";

// Every page here reads the session, so none can be prerendered at build time.
export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="animate-page-in relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      {/* A soft amber-to-violet wash behind the logo that fades out before the form. */}
      <div
        aria-hidden
        className="from-primary/20 to-group/20 pointer-events-none fixed inset-x-0 top-0 -z-10 h-80 bg-linear-to-br [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />
      <div className="flex justify-center">
        <BrandMark />
      </div>
      {children}
    </main>
  );
}
