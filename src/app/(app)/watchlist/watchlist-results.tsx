import { ListVideo, Users } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/layout/empty-state";
import { WatchlistRow } from "@/components/movies/watchlist-row";
import { buttonVariants } from "@/components/ui/button";
import { getDb } from "@/lib/db/client";
import { getTmdbClient } from "@/lib/tmdb/server";
import type { MemberAccess } from "@/services/access-service";
import { loadGroupContext } from "@/services/group-context-service";
import { listMembers } from "@/services/membership-service";
import { loadProviderDirectory } from "@/services/provider-service";
import {
  getMemberWatchlist,
  getMyWatchlist,
  getSharedPool,
  type WatchlistItem,
} from "@/services/watchlist-service";

export type View = { kind: "mine" } | { kind: "shared" } | { kind: "member"; profileId: string };

function Rows({
  items,
  directory,
  viewerProfileId,
  headingLevel = 2,
}: {
  items: readonly WatchlistItem[];
  directory: Awaited<ReturnType<typeof loadProviderDirectory>>;
  viewerProfileId: string;
  headingLevel?: 2 | 3;
}) {
  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <WatchlistRow
          key={item.movie.id}
          item={item}
          directory={directory}
          viewerProfileId={viewerProfileId}
          headingLevel={headingLevel}
        />
      ))}
    </ul>
  );
}

export async function WatchlistResults({ access, view }: { access: MemberAccess; view: View }) {
  const db = getDb();
  const client = getTmdbClient();
  const actor = { groupId: access.groupId, profileId: access.profile.id };
  const viewerProfileId = access.profile.id;
  const context = await loadGroupContext(db, access.groupId);
  const directory = await loadProviderDirectory(client, context.region, context.providers);

  if (view.kind === "mine") {
    const items = await getMyWatchlist(db, client, actor);
    if (items.length === 0) {
      return (
        <div className="space-y-4">
          <EmptyState
            icon={ListVideo}
            title="Non hai ancora proposto nessun film"
            description="Cerca un film nel catalogo e aggiungilo: più persone lo propongono, più possibilità ha di essere estratto."
          />
          <div className="flex justify-center">
            <Link href="/catalog" className={buttonVariants()}>
              Vai al catalogo
            </Link>
          </div>
        </div>
      );
    }
    return <Rows items={items} directory={directory} viewerProfileId={viewerProfileId} />;
  }

  if (view.kind === "member") {
    const { member, items } = await getMemberWatchlist(db, client, actor, view.profileId);
    return (
      <section aria-label={`Proposte di ${member.displayName}`} className="space-y-4">
        <h2 className="text-lg font-medium">Proposte di {member.displayName}</h2>
        {items.length === 0 ? (
          <EmptyState
            icon={ListVideo}
            title="Nessuna proposta"
            description={`${member.displayName} non ha ancora proposto film.`}
          />
        ) : (
          <Rows
            items={items}
            directory={directory}
            viewerProfileId={viewerProfileId}
            headingLevel={3}
          />
        )}
      </section>
    );
  }

  const [{ candidates, excluded }, members] = await Promise.all([
    getSharedPool(db, client, actor),
    listMembers(db, actor),
  ]);

  return (
    <div className="space-y-8">
      <nav aria-label="Proposte per persona">
        <p className="text-muted-foreground mb-2 text-xs">Vedi le proposte di</p>
        <ul className="flex flex-wrap gap-2">
          {members.map((member) => (
            <li key={member.profileId}>
              <Link
                href={
                  member.profileId === viewerProfileId
                    ? "/watchlist"
                    : `/watchlist?view=member&member=${member.profileId}`
                }
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {member.profileId === viewerProfileId ? "Te" : member.displayName}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {candidates.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nessun film in lista"
          description="Quando qualcuno propone un film disponibile sui vostri servizi, comparirà qui."
        />
      ) : (
        <section aria-labelledby="candidates" className="space-y-4">
          <h2 id="candidates" className="text-sm font-medium">
            Film estraibili
          </h2>
          <p className="text-muted-foreground text-sm">
            {candidates.length} {candidates.length === 1 ? "film estraibile" : "film estraibili"}.
            Il peso è il numero di persone che lo hanno proposto.
          </p>
          <Rows
            items={candidates}
            directory={directory}
            viewerProfileId={viewerProfileId}
            headingLevel={3}
          />
        </section>
      )}

      {excluded.length > 0 ? (
        <section aria-labelledby="excluded" className="space-y-4">
          <div>
            <h2 id="excluded" className="text-sm font-medium">
              Proposti ma non estraibili
            </h2>
            <p className="text-muted-foreground text-xs">
              Non entrano nell'estrazione finché non tornano disponibili.
            </p>
          </div>
          <Rows
            items={excluded}
            directory={directory}
            viewerProfileId={viewerProfileId}
            headingLevel={3}
          />
        </section>
      ) : null}
    </div>
  );
}
