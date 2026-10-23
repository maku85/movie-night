import { Badge } from "@/components/ui/badge";
import type { Availability } from "@/lib/tmdb/eligibility";

const LABELS: Record<Exclude<Availability, "ELIGIBLE">, string> = {
  NOT_AVAILABLE: "Non disponibile sui tuoi servizi",
  UNKNOWN: "Disponibilità non verificabile",
  WATCHED: "Già visto dal gruppo",
  ACTIVE: "Film della settimana",
};

export function availabilityLabel(availability: Exclude<Availability, "ELIGIBLE">): string {
  return LABELS[availability];
}

export function AvailabilityStatus({
  availability,
}: {
  availability: Exclude<Availability, "ELIGIBLE">;
}) {
  return (
    <Badge
      variant={availability === "ACTIVE" ? "default" : "secondary"}
      className="h-auto whitespace-normal"
    >
      {LABELS[availability]}
    </Badge>
  );
}
