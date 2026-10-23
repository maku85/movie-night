import { BrandMark } from "@/components/layout/bottom-nav";

// Every page here reads the session, so none can be prerendered at build time.
export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  // On phones the card sits right under the logo: centring it left short pages with a large empty band above.
  return (
    <main className="animate-page-in relative mx-auto flex w-full max-w-md flex-1 flex-col justify-start gap-6 px-4 py-8 sm:justify-center sm:py-10">
      {/* A soft amber-to-violet wash behind the logo that fades out before the form. */}
      <div
        aria-hidden
        className="from-primary/20 to-group/20 pointer-events-none fixed inset-x-0 top-0 -z-10 h-48 bg-linear-to-br [mask-image:linear-gradient(to_bottom,black,transparent)] sm:h-80"
      />
      <div className="flex justify-center">
        <BrandMark />
      </div>
      {children}
    </main>
  );
}
