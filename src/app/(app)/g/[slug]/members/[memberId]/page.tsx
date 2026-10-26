import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GroupLink } from "@/components/layout/group-context";
import { PageHeader } from "@/components/layout/page-header";
import { ListStats } from "@/components/movies/list-stats";
import { buttonVariants } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import { uuidParam } from "@/lib/validation/api";
import { getMemberProfile } from "@/services/stats-service";

export const metadata: Metadata = { title: "Profilo" };

export default async function MemberProfilePage({
  params,
}: PageProps<"/g/[slug]/members/[memberId]">) {
  const { slug, memberId } = await params;
  const access = await requireGroupMember(slug);
  const id = uuidParam.safeParse(memberId);
  if (!id.success) {
    notFound();
  }
  // The viewer's own page is the profile, where they can change things.
  if (id.data === access.profile.id) {
    redirect("/profile");
  }
  let profile: Awaited<ReturnType<typeof getMemberProfile>>;
  try {
    profile = await getMemberProfile(getDb(), actorOf(access), id.data);
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }
  const { member, stats } = profile;
  const isViewer = member.profileId === access.profile.id;

  return (
    <>
      <PageHeader title={member.displayName} />
      <div className="space-y-4">
        <section
          aria-label="Chi è"
          className="bg-card flex items-center gap-4 rounded-xl border p-5"
        >
          <MemberAvatar
            name={member.displayName}
            color={member.avatarColor}
            creature={member.avatarCreature}
            size="lg"
          />
          <p className="text-section min-w-0 [overflow-wrap:anywhere]">
            {member.displayName}
            {isViewer ? " (tu)" : ""}
          </p>
        </section>

        <section aria-labelledby="list" className="bg-card space-y-3 rounded-xl border p-5">
          <h2 id="list" className="text-section">
            {isViewer ? "La tua lista" : "La sua lista"}
          </h2>
          {stats ? (
            <>
              <ListStats stats={stats} own={isViewer} name={member.displayName} />
              {isViewer ? null : (
                <GroupLink
                  href={`/watchlist?view=member&member=${member.profileId}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Vedi i film proposti
                </GroupLink>
              )}
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              In questo gruppo le proposte sono anonime: non si vede cosa propone ciascuno.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
