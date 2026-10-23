import { cn } from "@/lib/utils";

/** The draw weight as filled dots, one per proposer, out of the members of the group. */
export function WeightDots({ weight, total }: { weight: number; total: number }) {
  const count = Math.max(total, weight);
  return (
    <span className="inline-flex items-center">
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: count }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed row of dots
            key={i}
            className={cn("size-2 rounded-full", i < weight ? "bg-group" : "bg-secondary")}
          />
        ))}
      </span>
      <span className="sr-only">
        {weight} {weight === 1 ? "proposta" : "proposte"} su {count}
      </span>
    </span>
  );
}
