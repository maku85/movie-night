import { MAX_GROUP_MEMBERS } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** The draw weight as filled dots, one per proposer, out of the most a group can have. */
export function WeightDots({ weight }: { weight: number }) {
  const total = Math.max(MAX_GROUP_MEMBERS, weight);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed row of dots
            key={i}
            className={cn("size-2 rounded-full", i < weight ? "bg-group" : "bg-secondary")}
          />
        ))}
      </span>
      <span className="text-muted-foreground text-meta">
        Proposto da {weight} {weight === 1 ? "persona" : "persone"}
      </span>
    </p>
  );
}
