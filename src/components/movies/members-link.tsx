import { History, Users } from "lucide-react";
import { GroupLink } from "@/components/layout/group-context";
import { AvatarStack } from "@/components/ui/member-avatar";
import type { MemberDirectoryEntry } from "@/services/membership-service";

const STRIP =
  "bg-card hover:bg-muted focus-visible:ring-ring flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none";

/** Where the Home leads besides the film: the group's faces, and the evenings already held. */
export function GroupShortcuts({ members }: { members: readonly MemberDirectoryEntry[] }) {
  return (
    <div className="mt-6 grid max-w-3xl gap-3 sm:grid-cols-2">
      <MembersLink members={members} />
      <GroupLink href="/history" className={STRIP}>
        <span className="font-medium">Storico delle serate</span>
        <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5">
          <History aria-hidden className="size-4" />
          Vedi
        </span>
      </GroupLink>
    </div>
  );
}

/** A strip with the group's faces that leads to the members page. */
export function MembersLink({ members }: { members: readonly MemberDirectoryEntry[] }) {
  return (
    <GroupLink href="/members" className={STRIP}>
      <span className="flex min-w-0 items-center gap-3">
        <AvatarStack names={members.map((member) => member.displayName)} looks={members} max={5} />
        <span className="font-medium">
          {members.length === 1 ? "1 persona nel gruppo" : `${members.length} persone nel gruppo`}
        </span>
      </span>
      <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5">
        <Users aria-hidden className="size-4" />
        Vedi i membri
      </span>
    </GroupLink>
  );
}
