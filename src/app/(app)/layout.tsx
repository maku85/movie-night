// Every page here reads the session, so none can be prerendered at build time.
export const dynamic = "force-dynamic";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return children;
}
