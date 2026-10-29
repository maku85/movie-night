import { AttendanceButtons } from "@/components/movies/attendance-buttons";
import type { AttendanceStatus, AttendanceSummary } from "@/services/attendance-service";

const UPCOMING_GROUPS: readonly [AttendanceStatus, string][] = [
  ["YES", "Ci sono"],
  ["MAYBE", "Forse"],
  ["NO", "Non ci sono"],
];

const WATCHED_GROUPS: readonly [AttendanceStatus, string][] = [
  ["YES", "Presenti"],
  ["NO", "Assenti"],
];

/**
 * Who is coming (or who came), and the viewer's own answer. Without a `screeningId` it is the
 * evening whose date is announced and whose movie is not picked yet.
 */
export function AttendancePanel({
  attendance,
  watched = false,
  headingLevel = 3,
}: {
  attendance: AttendanceSummary & { screeningId?: string };
  watched?: boolean;
  headingLevel?: 2 | 3 | 4;
}) {
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4";
  const groups = watched ? WATCHED_GROUPS : UPCOMING_GROUPS;
  return (
    // Not a <section>: a page holds one panel per watched film, and landmarks need unique names.
    <div className="space-y-3">
      <Heading className="text-section">{watched ? "Chi c’era" : "Chi viene"}</Heading>
      <AttendanceButtons
        screeningId={attendance.screeningId ?? null}
        mine={attendance.mine}
        watched={watched}
        legend={watched ? "Eri alla serata?" : "Ci sarai?"}
      />
      {attendance.responses.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nessuno ha ancora risposto.</p>
      ) : (
        <dl className="grid gap-1.5 text-sm">
          {groups.map(([status, label]) => {
            const names = attendance.responses
              .filter((response) => response.status === status)
              .map((response) => response.displayName);
            return names.length === 0 ? null : (
              <div key={status} className="flex flex-wrap gap-x-2">
                <dt className="font-medium">{`${label} (${names.length})`}:</dt>
                <dd className="text-muted-foreground">{names.join(", ")}</dd>
              </div>
            );
          })}
        </dl>
      )}
      {attendance.pending.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          <span className="text-foreground font-medium">Senza risposta:</span>{" "}
          {attendance.pending.map((member) => member.displayName).join(", ")}
        </p>
      ) : null}
    </div>
  );
}
