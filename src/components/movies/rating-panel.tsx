import { Star } from "lucide-react";
import { IWasThereButton } from "@/components/movies/attendance-buttons";
import { RatingForm } from "@/components/movies/rating-form";
import { groupRatingLabel } from "@/lib/format";
import type { ScreeningRatings } from "@/services/ratings-service";

/** The group's votes on a watched film, by name, and the form for the viewer's own. */
export function RatingPanel({
  ratings,
  headingLevel = 4,
  attendanceShown = false,
}: {
  ratings: ScreeningRatings;
  headingLevel?: 3 | 4;
  /** The attendance buttons are on the same card, so a second "I was there" is not offered. */
  attendanceShown?: boolean;
}) {
  const Heading = `h${headingLevel}` as "h3" | "h4";
  const summary = groupRatingLabel(ratings.average, ratings.entries.length);
  return (
    <div className="space-y-3">
      <Heading className="text-section">Voti</Heading>
      <p className="text-sm">
        {summary ? (
          <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
            <Star aria-hidden className="text-primary size-4 fill-current" />
            {summary}
          </span>
        ) : (
          <span className="text-muted-foreground">Nessun voto ancora.</span>
        )}
      </p>
      {ratings.entries.length > 0 ? (
        <ul className="grid gap-2 text-sm">
          {ratings.entries.map((entry) => (
            <li key={entry.profileId ?? `${entry.updatedAt.toISOString()}-${entry.score}`}>
              <span className="font-medium">{entry.displayName ?? "Ex membro"}</span>
              <span className="text-muted-foreground tabular-nums">{` — ${entry.score}/5`}</span>
              {entry.comment ? <p className="text-muted-foreground">{entry.comment}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {ratings.viewerAttended ? (
        <RatingForm
          // A new key when the saved vote changes resets the form to what was stored.
          key={`${ratings.mine?.score ?? 0}-${ratings.mine?.comment ?? ""}`}
          screeningId={ratings.screeningId}
          initial={ratings.mine}
        />
      ) : (
        <div className="grid gap-2">
          <p className="text-muted-foreground text-sm">Può votare solo chi era alla serata.</p>
          {attendanceShown ? (
            <p className="text-muted-foreground text-sm">
              Se c’eri, segnalo con «C’ero» qui sopra.
            </p>
          ) : (
            <div>
              <IWasThereButton screeningId={ratings.screeningId} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
