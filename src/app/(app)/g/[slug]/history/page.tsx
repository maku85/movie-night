import { BarChart3, Dices, History, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/layout/empty-state";
import { GroupLink } from "@/components/layout/group-context";
import { PageHeader } from "@/components/layout/page-header";
import { AttendancePanel } from "@/components/movies/attendance-panel";
import { MoviePoster } from "@/components/movies/movie-poster";
import { PageNav } from "@/components/movies/pagination";
import { RatingPanel } from "@/components/movies/rating-panel";
import { ThemeTag } from "@/components/movies/theme-banner";
import { buttonVariants } from "@/components/ui/button";
import { AvatarStack } from "@/components/ui/member-avatar";
import { StatusBadge } from "@/components/ui/status-badge";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { formatMonth, proposersLabel, releaseYear, ticketParts } from "@/lib/format";
import { historyQuerySchema } from "@/lib/validation/api";
import { getAttendance, type ScreeningAttendance } from "@/services/attendance-service";
import { getFeatureStates } from "@/services/feature-service";
import { getRatings, type ScreeningRatings } from "@/services/ratings-service";
import { type HistoryItem, listScreeningHistory } from "@/services/screening-service";

export const metadata: Metadata = { title: "Storico" };

/** Consecutive items of the same month; the list is already newest first. */
function groupByMonth(items: readonly HistoryItem[], timeZone: string) {
  const groups: { month: string; items: HistoryItem[] }[] = [];
  for (const item of items) {
    const month = formatMonth(item.watchedAt, timeZone);
    const last = groups.at(-1);
    if (last?.month === month) {
      last.items.push(item);
    } else {
      groups.push({ month, items: [item] });
    }
  }
  return groups;
}

export default async function HistoryPage({
  params,
  searchParams,
}: PageProps<"/g/[slug]/history">) {
  const { slug } = await params;
  const access = await requireGroupMember(slug);
  const parsed = historyQuerySchema.safeParse(await searchParams);
  const db = getDb();
  const actor = actorOf(access);
  const history = await listScreeningHistory(db, actor, parsed.success ? parsed.data : {});
  const features = await getFeatureStates(db, actor);
  const attendance = features.ATTENDANCE.enabled
    ? await getAttendance(
        db,
        actor,
        history.items.map((item) => item.screeningId),
      )
    : new Map<string, ScreeningAttendance>();
  const ratings = features.RATINGS.enabled
    ? await getRatings(
        db,
        actor,
        history.items.map((item) => item.screeningId),
      )
    : new Map<string, ScreeningRatings>();
  return (
    <>
      <PageHeader
        title="Storico"
        description="I film che avete già visto insieme."
        action={
          features.STATS.enabled ? (
            <GroupLink href="/stats" className={buttonVariants({ variant: "outline" })}>
              <BarChart3 aria-hidden />
              Statistiche
            </GroupLink>
          ) : null
        }
      />
      {history.items.length === 0 ? (
        <EmptyState
          icon={History}
          title="Ancora nessun film visto"
          description="Dopo la prima serata, il film comparirà qui."
        >
          <GroupLink href="/watchlist" className={buttonVariants({ size: "lg" })}>
            Vai alle Liste
          </GroupLink>
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {groupByMonth(history.items, access.timeZone).map((group) => (
            <section key={group.month} aria-label={group.month}>
              <h2 className="text-section mb-3 capitalize">{group.month}</h2>
              <ol className="grid gap-3 lg:grid-cols-2">
                {group.items.map((item) => (
                  <HistoryEntry
                    key={item.screeningId}
                    item={item}
                    viewerProfileId={access.profile.id}
                    timeZone={access.timeZone}
                    attendance={attendance.get(item.screeningId) ?? null}
                    ratings={ratings.get(item.screeningId) ?? null}
                  />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
      {history.totalPages > 1 ? (
        <PageNav
          label="Pagine dello storico"
          page={history.page}
          totalPages={history.totalPages}
          hrefFor={(page) => `/history?page=${page}`}
        />
      ) : null}
    </>
  );
}

function HistoryEntry({
  item,
  viewerProfileId,
  timeZone,
  attendance,
  ratings,
}: {
  item: HistoryItem;
  viewerProfileId: string;
  timeZone: string;
  attendance: ScreeningAttendance | null;
  ratings: ScreeningRatings | null;
}) {
  const date = ticketParts(item.watchedAt, timeZone);
  const year = releaseYear(item.movie.releaseDate);
  const proposedBy = proposersLabel(item.proposers, viewerProfileId);
  return (
    <li className="grid grid-cols-[3rem_1fr] gap-3">
      <time
        dateTime={item.watchedAt.toISOString()}
        className="flex flex-col items-center pt-2 leading-none"
      >
        <span aria-hidden className="text-2xl font-semibold tabular-nums">
          {date.day}
        </span>
        <span aria-hidden className="text-muted-foreground text-meta mt-1 uppercase">
          {date.weekday.slice(0, 3)}
        </span>
        <span className="sr-only">{`${date.weekday} ${date.day} ${date.month} ${date.year}`}</span>
      </time>
      <div className="bg-card grid grid-cols-[4rem_1fr] gap-3 rounded-xl border p-3">
        <MoviePoster path={item.movie.posterPath} title={item.movie.title} decorative size="w154" />
        <div className="min-w-0 space-y-2">
          <div>
            <h3 className="leading-snug font-semibold">{item.movie.title}</h3>
            {year ? <p className="text-muted-foreground text-meta tabular-nums">{year}</p> : null}
          </div>
          {item.selectionSource === "ADMIN" ? (
            <StatusBadge tone="info" icon={UserCheck}>
              {`Scelto da ${item.selectedByName ?? "un amministratore"}`}
            </StatusBadge>
          ) : (
            <StatusBadge tone="neutral" icon={Dices}>
              Estratto a sorte
            </StatusBadge>
          )}
          {item.theme ? <ThemeTag theme={item.theme} /> : null}
          {item.memberDrawNote ? (
            <p className="text-muted-foreground text-meta">{item.memberDrawNote}</p>
          ) : null}
          {item.varietyNote ? (
            <p className="text-muted-foreground text-meta">{item.varietyNote}</p>
          ) : null}
          {proposedBy ? (
            <div className="flex items-center gap-2">
              <AvatarStack names={item.proposers.map((p) => p.displayName)} />
              <p className="text-muted-foreground text-meta">{proposedBy}</p>
            </div>
          ) : null}
        </div>
        {attendance || ratings ? (
          <div className="col-span-2 grid gap-5">
            {attendance ? (
              <AttendancePanel attendance={attendance} watched headingLevel={4} />
            ) : null}
            {ratings ? (
              <RatingPanel ratings={ratings} attendanceShown={attendance !== null} />
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
