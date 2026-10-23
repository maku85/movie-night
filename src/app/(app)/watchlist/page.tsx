import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { requireMember } from "@/lib/auth/guards";
import { DomainError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { uuidParam } from "@/lib/validation/api";
import { cleanParams } from "@/lib/validation/catalog";
import { ResultsSkeleton } from "../catalog/results-skeleton";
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

function Tab({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-primary text-primary-foreground"
          : "bg-secondary text-secondary-foreground hover:bg-secondary/80",
      )}
    >
      {children}
    </Link>
  );
}

export default async function WatchlistPage({ searchParams }: PageProps<"/watchlist">) {
  const access = await requireMember();
  const view = parseView(cleanParams(await searchParams));

  return (
    <>
      <PageHeader title="Liste" description="I film che proponi e quelli proposti dal gruppo." />
      <nav aria-label="Viste delle liste" className="mb-6 flex gap-2">
        <Tab href="/watchlist" active={view.kind === "mine"}>
          La mia lista
        </Tab>
        <Tab href="/watchlist?view=shared" active={view.kind !== "mine"}>
          Lista condivisa
        </Tab>
      </nav>
      <Suspense key={JSON.stringify(view)} fallback={<ResultsSkeleton />}>
        <ResultsOrNotFound access={access} view={view} />
      </Suspense>
      <TmdbAttribution className="mt-10" />
    </>
  );
}

async function ResultsOrNotFound({
  access,
  view,
}: {
  access: Awaited<ReturnType<typeof requireMember>>;
  view: View;
}) {
  try {
    return await WatchlistResults({ access, view });
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }
}
