import { AppChrome, chromeProps } from "@/components/layout/app-chrome";
import { requireGroupMember } from "@/lib/auth/guards";

// Every page here reads the session, so none can be prerendered at build time.
export const dynamic = "force-dynamic";

export default async function GroupLayout({ children, params }: LayoutProps<"/g/[slug]">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  return <AppChrome {...chromeProps(access)}>{children}</AppChrome>;
}
