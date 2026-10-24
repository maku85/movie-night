import { AppChrome, chromeProps } from "@/components/layout/app-chrome";
import { requireLandingGroup } from "@/lib/auth/guards";

// Like the profile: about the person, framed by the group `/` would open.
export default async function GroupsLayout({ children }: LayoutProps<"/groups">) {
  const access = await requireLandingGroup();
  return <AppChrome {...chromeProps(access)}>{children}</AppChrome>;
}
