import { Plus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireGroupList } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatDateTime, memberCountLabel } from "@/lib/format";
import { groupPath } from "@/lib/group-path";
import { listGroupOverviews } from "@/services/group-list-service";
import { LeaveGroupButton } from "./leave-group-button";

export const metadata: Metadata = { title: "I tuoi gruppi" };

export default async function GroupsPage() {
  const { profile } = await requireGroupList();
  const groups = await listGroupOverviews(getDb(), profile.id);
  const canCreate = groups.some((group) => group.role === "ADMIN");

  return (
    <>
      <PageHeader
        title="I tuoi gruppi"
        description="Ogni gruppo ha le sue liste, le sue serate e i suoi membri."
        action={
          canCreate ? (
            <Link href="/groups/new" className={buttonVariants({ variant: "outline" })}>
              <Plus aria-hidden />
              Crea un gruppo
            </Link>
          ) : null
        }
      />
      {groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Non fai parte di nessun gruppo"
          description="Chiedi a un amministratore il link d'invito."
        />
      ) : (
        <ul className="grid gap-3">
          {groups.map((group) => (
            <li key={group.groupId}>
              <Card className="gap-1 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-section min-w-0 [overflow-wrap:anywhere]">
                    {/* No prefetch: it would open the group in the background and remember it. */}
                    <Link
                      href={groupPath(group.slug)}
                      prefetch={false}
                      className="focus-visible:ring-ring rounded-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                    >
                      {group.groupName}
                    </Link>
                  </h2>
                  <Badge variant="secondary">
                    {group.role === "ADMIN" ? "Amministratore" : "Membro"}
                  </Badge>
                </div>
                <p className="text-muted-foreground text-sm">
                  {memberCountLabel(group.members)} ·{" "}
                  {group.next
                    ? `${group.next.postponed ? "Posticipata" : "Prossima serata"}: ${group.next.title}${
                        group.next.scheduledFor
                          ? `, ${formatDateTime(group.next.scheduledFor, group.timeZone)}`
                          : ""
                      }`
                    : "Nessuna serata in programma."}
                </p>
                <div className="pt-2">
                  <LeaveGroupButton slug={group.slug} groupName={group.groupName} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
