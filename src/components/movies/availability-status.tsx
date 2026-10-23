import { Ban, CheckCheck, CircleHelp, Clapperboard, type LucideIcon } from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import type { Availability } from "@/lib/tmdb/eligibility";

type Ineligible = Exclude<Availability, "ELIGIBLE">;

const STATES: Record<Ineligible, { label: string; tone: StatusTone; icon: LucideIcon }> = {
  NOT_AVAILABLE: { label: "Non disponibile sui tuoi servizi", tone: "neutral", icon: Ban },
  UNKNOWN: { label: "Disponibilità non verificabile", tone: "neutral", icon: CircleHelp },
  WATCHED: { label: "Già visto dal gruppo", tone: "success", icon: CheckCheck },
  ACTIVE: { label: "Film della settimana", tone: "info", icon: Clapperboard },
};

export function availabilityLabel(availability: Ineligible): string {
  return STATES[availability].label;
}

export function AvailabilityStatus({ availability }: { availability: Ineligible }) {
  const { label, tone, icon } = STATES[availability];
  return (
    <StatusBadge tone={tone} icon={icon}>
      {label}
    </StatusBadge>
  );
}
