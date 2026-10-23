import { plotOf } from "@/lib/format";
import { ExpandableText } from "./expandable-text";

/** The plot of a movie: Italian, else the English one with a note saying so, else a notice. */
export function Plot({
  overview,
  fallback,
}: {
  overview: string;
  fallback: string | null | undefined;
}) {
  const plot = plotOf(overview, fallback);
  if (!plot) {
    return <p className="text-muted-foreground">Trama non disponibile.</p>;
  }
  if (!plot.english) {
    return <ExpandableText text={plot.text} />;
  }
  return (
    <div className="space-y-1.5">
      <p className="text-muted-foreground text-sm">
        Trama in inglese: in italiano non è ancora disponibile.
      </p>
      <div lang="en">
        <ExpandableText text={plot.text} />
      </div>
    </div>
  );
}
