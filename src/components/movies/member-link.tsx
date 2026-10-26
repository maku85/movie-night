import Link from "next/link";
import type { ComponentProps } from "react";
import { GroupLink } from "@/components/layout/group-context";

/** The link to a member's page; for the viewer it leads to their own profile, not the group's view of it. */
export function MemberLink({
  profileId,
  viewerProfileId,
  ...props
}: { profileId: string; viewerProfileId: string } & Omit<ComponentProps<typeof Link>, "href">) {
  return profileId === viewerProfileId ? (
    <Link href="/profile" prefetch={false} {...props} />
  ) : (
    <GroupLink href={`/members/${profileId}`} {...props} />
  );
}
