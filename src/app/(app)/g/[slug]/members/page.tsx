import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { MemberLink } from "@/components/movies/member-link";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { listMemberDirectory } from "@/services/membership-service";

export const metadata: Metadata = { title: "Membri" };

export default async function MembersPage({ params }: PageProps<"/g/[slug]/members">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const members = await listMemberDirectory(getDb(), actorOf(access));

  return (
    <>
      <PageHeader
        title="Membri"
        description={
          members.length === 1 ? "Una persona nel gruppo." : `${members.length} persone nel gruppo.`
        }
      />
      <ul className="max-w-3xl divide-y rounded-xl border">
        {members.map((member) => (
          <li key={member.profileId}>
            <MemberLink
              profileId={member.profileId}
              viewerProfileId={access.profile.id}
              className="hover:bg-muted focus-visible:ring-ring flex min-h-14 items-center gap-3 p-4 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
            >
              <MemberAvatar
                name={member.displayName}
                color={member.avatarColor}
                creature={member.avatarCreature}
              />
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
                {member.displayName}
                {member.profileId === access.profile.id ? " (tu)" : ""}
              </span>
            </MemberLink>
          </li>
        ))}
      </ul>
    </>
  );
}
