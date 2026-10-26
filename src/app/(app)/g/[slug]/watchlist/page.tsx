import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ListRowsSkeleton } from "@/components/layout/page-skeletons";
import { ActiveFilters, CatalogFilters } from "@/components/movies/catalog-filters";
import { MemberBanner } from "@/components/movies/member-banner";
import { ThemeBanner } from "@/components/movies/theme-banner";
import { WatchlistTransfer } from "@/components/movies/watchlist-transfer";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { actorOf, type GroupAccess, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import { groupPath } from "@/lib/group-path";
import { type ListFilters, listFiltersOf } from "@/lib/list-filters";
import { loadGenresOrEmpty } from "@/lib/tmdb/server";
import { uuidParam } from "@/lib/validation/api";
import { cleanParams, parseCatalogQueryLeniently } from "@/lib/validation/catalog";
import { isFeatureEnabled } from "@/services/feature-service";
import { getNextMember } from "@/services/member-draw-service";
import { getNextTheme } from "@/services/theme-service";
import { getWatchlistCounts } from "@/services/watchlist-service";
import { type View, WatchlistResults } from "./watchlist-results";

export const metadata: Metadata = { title: "Liste" };

function parseView(params: Record<string, string>): View {
  if (params.view === "shared") {
    return { kind: "shared" };
  }
  if (params.view === "member") {
    const member = uuidParam.safeParse(params.member);
    if (member.success) {
      return { kind: "member", profileId: member.data };
    }
  }
  return { kind: "mine" };
}

export default async function WatchlistPage({
  params,
  searchParams,
}: PageProps<"/g/[slug]/watchlist">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const db = getDb();
  // Admins keep the shared list and the per-member view: anonymity hides proposers from members.
  const anonymous =
    access.role !== "ADMIN" && (await isFeatureEnabled(db, access.groupId, "ANONYMOUS_PROPOSALS"));
  const parsed = parseView(cleanParams(await searchParams));
  // Anonymous proposals have neither a shared list nor a per-member view: an old link falls back
  // to the member's own list.
  const view: View = anonymous ? { kind: "mine" } : parsed;
  const rawParams = await searchParams;
  const query = parseCatalogQueryLeniently(rawParams);
  // A list has no text search, no paging and only two orders besides its own.
  const filters = listFiltersOf(query);
  const listQuery = { ...query, q: undefined, view: undefined, page: 1, sort: filters.sort };
  // Which list is open travels with the filters.
  const extra: Record<string, string> =
    view.kind === "shared"
      ? { view: "shared" }
      : view.kind === "member"
        ? { view: "member", member: view.profileId }
        : {};
  const genres = await loadGenresOrEmpty();
  const counts = await getWatchlistCounts(db, actorOf(access));
  const theme = await getNextTheme(db, actorOf(access));
  const nextMember = await getNextMember(db, actorOf(access));

  return (
    <>
      <PageHeader
        title="Liste"
        description={
          anonymous ? "I film che proponi." : "I film che proponi e quelli proposti dal gruppo."
        }
      />
      {nextMember ? (
        <MemberBanner announced={nextMember} viewerProfileId={access.profile.id} />
      ) : null}
      {theme ? <ThemeBanner theme={theme} catalogShortcuts /> : null}
      {anonymous ? null : (
        <SegmentedControl
          label="Viste delle liste"
          segments={[
            {
              href: "/watchlist",
              label: "La mia lista",
              count: counts.mine,
              active: view.kind === "mine",
            },
            {
              href: "/watchlist?view=shared",
              label: "Condivisa",
              count: counts.shared ?? undefined,
              active: view.kind !== "mine",
            },
          ]}
        />
      )}
      {view.kind === "mine" ? <WatchlistTransfer /> : null}
      <CatalogFilters
        list
        query={listQuery}
        genres={genres}
        action={groupPath(slug, "/watchlist")}
        extra={extra}
      />
      <ActiveFilters query={listQuery} genres={genres} path="/watchlist" extra={extra} />
      <Suspense key={JSON.stringify([view, filters])} fallback={<ListRowsSkeleton />}>
        <ResultsOrNotFound access={access} view={view} filters={filters} />
      </Suspense>
    </>
  );
}

async function ResultsOrNotFound({
  access,
  view,
  filters,
}: {
  access: GroupAccess;
  view: View;
  filters: ListFilters;
}) {
  try {
    return await WatchlistResults({ access, view, filters });
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }
}
