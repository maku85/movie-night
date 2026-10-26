import { ChevronDown, ListVideo, SearchX, Users } from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupLink } from "@/components/layout/group-context";
import { WatchlistRow } from "@/components/movies/watchlist-row";
import { buttonVariants } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import type { GroupAccess } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { filterList, type ListFilters } from "@/lib/list-filters";
import { matchesTheme } from "@/lib/selection/theme";
import { getTmdbClient } from "@/lib/tmdb/server";
import { cn } from "@/lib/utils";
import type { Theme } from "@/lib/validation/features";
import { loadGroupContext } from "@/services/group-context-service";
import { listMembers, type MemberSummary } from "@/services/membership-service";
import { loadProviderDirectory } from "@/services/provider-service";
import { getNextTheme } from "@/services/theme-service";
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
  memberCount,
  showProposers = true,
  theme = null,
}: {
  items: readonly WatchlistItem[];
  directory: Awaited<ReturnType<typeof loadProviderDirectory>>;
  viewerProfileId: string;
  headingLevel?: 2 | 3;
  memberCount: number;
  showProposers?: boolean;
  theme?: Theme | null;
}) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {items.map((item) => (
        <WatchlistRow
          key={item.movie.id}
          item={item}
          directory={directory}
          viewerProfileId={viewerProfileId}
          headingLevel={headingLevel}
          memberCount={memberCount}
          showProposers={showProposers}
          theme={theme}
        />
      ))}
    </ul>
  );
}

/** Whose proposals to look at: everyone, or one member. The chips scroll sideways on a phone. */
function MemberChips({
  members,
  viewerProfileId,
  activeProfileId,
}: {
  members: readonly MemberSummary[];
  viewerProfileId: string;
  activeProfileId: string | null;
}) {
  const chip = (active: boolean) =>
    cn(
      "focus-visible:ring-ring inline-flex h-11 items-center gap-2 rounded-full border pr-4 pl-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none",
      active
        ? "border-group bg-group/15 text-foreground"
        : "bg-card hover:bg-muted border-border text-foreground",
    );
  return (
    <nav aria-label="Proposte per persona" className="-mx-4 mb-6">
      <p className="text-muted-foreground mb-2 px-4 text-xs">Vedi le proposte di</p>
      <ul className="flex snap-x gap-2 overflow-x-auto px-4 pb-1">
        <li className="snap-start">
          <GroupLink
            href="/watchlist?view=shared"
            aria-current={activeProfileId === null ? "page" : undefined}
            className={cn(chip(activeProfileId === null), "pl-4")}
          >
            Tutti
          </GroupLink>
        </li>
        {members.map((member) => {
          const isViewer = member.profileId === viewerProfileId;
          const active = member.profileId === activeProfileId;
          return (
            <li key={member.profileId} className="snap-start">
              <GroupLink
                href={isViewer ? "/watchlist" : `/watchlist?view=member&member=${member.profileId}`}
                aria-current={active ? "page" : undefined}
                className={chip(active)}
              >
                <MemberAvatar
                  name={member.displayName}
                  color={member.avatarColor}
                  creature={member.avatarCreature}
                />
                {isViewer ? "Te" : member.displayName}
              </GroupLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The list has movies but none passes the filters: say so, and how to see them again. */
function NoMatch() {
  return (
    <EmptyState
      icon={SearchX}
      title="Nessun film corrisponde ai filtri"
      description="Cambia o togli qualche filtro per rivedere la lista."
    />
  );
}

export async function WatchlistResults({
  access,
  view,
  filters,
}: {
  access: GroupAccess;
  view: View;
  filters: ListFilters;
}) {
  const db = getDb();
  const client = getTmdbClient();
  const actor = { groupId: access.groupId, profileId: access.profile.id };
  const viewerProfileId = access.profile.id;
  const context = await loadGroupContext(db, access.groupId);
  const directory = await loadProviderDirectory(client, context.region, context.providers);
  const theme = await getNextTheme(db, actor);

  if (view.kind === "mine") {
    const all = await getMyWatchlist(db, client, actor);
    const items = filterList(all, filters);
    if (all.length > 0 && items.length === 0) {
      return <NoMatch />;
    }
    if (items.length === 0) {
      return (
        <EmptyState
          icon={ListVideo}
          title="Non hai ancora proposto nessun film"
          description="Cerca un film nel catalogo e aggiungilo: più persone lo propongono, più possibilità ha di essere estratto."
        >
          <GroupLink href="/catalog" className={buttonVariants({ size: "lg" })}>
            Vai al catalogo
          </GroupLink>
        </EmptyState>
      );
    }
    return (
      <Rows
        items={items}
        directory={directory}
        viewerProfileId={viewerProfileId}
        memberCount={1}
        showProposers={false}
        theme={theme}
      />
    );
  }

  const members = await listMembers(db, actor);

  if (view.kind === "member") {
    const { member, items: all } = await getMemberWatchlist(db, client, actor, view.profileId);
    const items = filterList(all, filters);
    return (
      <>
        <MemberChips
          members={members}
          viewerProfileId={viewerProfileId}
          activeProfileId={member.profileId}
        />
        <section aria-label={`Proposte di ${member.displayName}`} className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-section">Proposte di {member.displayName}</h2>
            <GroupLink
              href={`/members/${member.profileId}`}
              className="text-sm underline underline-offset-4"
            >
              Vedi il profilo
            </GroupLink>
          </div>
          {all.length > 0 && items.length === 0 ? (
            <NoMatch />
          ) : items.length === 0 ? (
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
              memberCount={members.length}
              theme={theme}
            />
          )}
        </section>
      </>
    );
  }

  const pool = await getSharedPool(db, client, actor);
  const candidates = filterList(pool.candidates, filters);
  const excluded = filterList(pool.excluded, filters);
  const nothingPasses =
    candidates.length + excluded.length === 0 && pool.candidates.length + pool.excluded.length > 0;

  return (
    <>
      <MemberChips members={members} viewerProfileId={viewerProfileId} activeProfileId={null} />
      <div className="space-y-8">
        {nothingPasses ? (
          <NoMatch />
        ) : candidates.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Nessun film in lista"
            description="Quando qualcuno propone un film disponibile sui vostri servizi, comparirà qui."
          />
        ) : (
          <section aria-labelledby="candidates" className="space-y-4">
            <div>
              <h2 id="candidates" className="text-section">
                Film estraibili
              </h2>
              <p className="text-muted-foreground text-sm">
                {candidates.length}{" "}
                {candidates.length === 1 ? "film estraibile" : "film estraibili"}. Più persone lo
                propongono, più possibilità ha di essere estratto.
                {theme
                  ? ` Rispettano il tema ${candidates.filter((item) => matchesTheme(item.movie, theme)).length} su ${candidates.length}: solo quelli possono uscire.`
                  : ""}
              </p>
            </div>
            <Rows
              items={candidates}
              directory={directory}
              viewerProfileId={viewerProfileId}
              headingLevel={3}
              memberCount={members.length}
              theme={theme}
            />
          </section>
        )}

        {excluded.length > 0 ? (
          <details className="group">
            <summary className="focus-visible:ring-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              <div>
                <h2 className="text-section">Proposti ma non estraibili ({excluded.length})</h2>
                <p className="text-muted-foreground text-xs">
                  Non entrano nell'estrazione finché non tornano disponibili.
                </p>
              </div>
              <ChevronDown
                aria-hidden
                className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-open:rotate-180"
              />
            </summary>
            <div className="mt-4">
              <Rows
                items={excluded}
                directory={directory}
                viewerProfileId={viewerProfileId}
                headingLevel={3}
                memberCount={members.length}
                theme={theme}
              />
            </div>
          </details>
        ) : null}
      </div>
    </>
  );
}
