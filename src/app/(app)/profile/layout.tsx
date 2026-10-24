import { AppChrome, chromeProps } from "@/components/layout/app-chrome";
import { requireLandingGroup } from "@/lib/auth/guards";

// The profile belongs to the person, not to a group; the bar shows the group `/` would open.
export default async function ProfileLayout({ children }: LayoutProps<"/profile">) {
  const access = await requireLandingGroup();
  return <AppChrome {...chromeProps(access)}>{children}</AppChrome>;
}
