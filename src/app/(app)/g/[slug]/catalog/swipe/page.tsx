import { Undo2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupLink } from "@/components/layout/group-context";
import { PageHeader } from "@/components/layout/page-header";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { groupPath } from "@/lib/group-path";
import { cleanParams } from "@/lib/validation/catalog";
import { getFeatureStates } from "@/services/feature-service";
import { listDismissed } from "@/services/swipe-service";
import { DismissedList } from "./dismissed-list";

export const metadata: Metadata = { title: "Film scartati" };

// The deck is the third view of the catalog (`/catalog?view=cards`); this page keeps the list of
// dismissed movies, and sends the old address of the deck to its new place.
export default async function SwipePage({
  params,
  searchParams,
}: PageProps<"/g/[slug]/catalog/swipe">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  if (cleanParams(await searchParams).view !== "dismissed") {
    redirect(groupPath(slug, "/catalog?view=cards"));
  }
  const db = getDb();
  const actor = actorOf(access);
  const features = await getFeatureStates(db, actor);
  if (!features.CATALOG_SWIPE.enabled) {
    notFound();
  }

  const movies = await listDismissed(db, actor);
  return (
    <>
      <PageHeader
        title="Film scartati"
        description="Non compaiono più nel mazzo. Rimettili dentro se hai cambiato idea."
      />
      <p className="mb-4">
        <GroupLink
          href="/catalog?view=cards"
          className="text-primary text-sm font-medium underline underline-offset-4"
        >
          Torna al mazzo
        </GroupLink>
      </p>
      {movies.length === 0 ? (
        <EmptyState
          icon={Undo2}
          title="Nessun film scartato"
          description="Quando scarti un film dal mazzo lo ritrovi qui."
        />
      ) : (
        <DismissedList
          movies={movies.map(({ id, tmdbId, title, releaseDate, posterPath }) => ({
            id,
            tmdbId,
            title,
            releaseDate,
            posterPath,
          }))}
        />
      )}
    </>
  );
}
