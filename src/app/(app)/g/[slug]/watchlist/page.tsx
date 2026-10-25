import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ListRowsSkeleton } from "@/components/layout/page-skeletons";
import { ThemeBanner } from "@/components/movies/theme-banner";
import { WatchlistTransfer } from "@/components/movies/watchlist-transfer";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { actorOf, type GroupAccess, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError } from "@/lib/errors";
import { uuidParam } from "@/lib/validation/api";
import { cleanParams } from "@/lib/validation/catalog";
import { isFeatureEnabled } from "@/services/feature-service";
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
  const anonymous = await isFeatureEnabled(db, access.groupId, "ANONYMOUS_PROPOSALS");
  const parsed = parseView(cleanParams(await searchParams));
  // Anonymous proposals have no per-member view: an old link falls back to the shared list.
  const view: View = anonymous && parsed.kind === "member" ? { kind: "shared" } : parsed;
  const counts = await getWatchlistCounts(db, actorOf(access));
  const theme = await getNextTheme(db, actorOf(access));

  return (
    <>
      <PageHeader title="Liste" description="I film che proponi e quelli proposti dal gruppo." />
      {theme ? <ThemeBanner theme={theme} catalogShortcuts /> : null}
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
            count: counts.shared,
            active: view.kind !== "mine",
          },
        ]}
      />
      {view.kind === "mine" ? <WatchlistTransfer /> : null}
      <Suspense key={JSON.stringify(view)} fallback={<ListRowsSkeleton />}>
        <ResultsOrNotFound access={access} view={view} anonymous={anonymous} />
      </Suspense>
    </>
  );
}

async function ResultsOrNotFound({
  access,
  view,
  anonymous,
}: {
  access: GroupAccess;
  view: View;
  anonymous: boolean;
}) {
  try {
    return await WatchlistResults({ access, view, anonymous });
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }
}
