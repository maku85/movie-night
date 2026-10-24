import { GroupLink } from "@/components/layout/group-context";
import { cn } from "@/lib/utils";

export type Segment = { href: string; label: string; count?: number; active: boolean };

/** Two or three views of the same page as links, one of them current. Full width, 44 px tall. */
export function SegmentedControl({ label, segments }: { label: string; segments: Segment[] }) {
  return (
    <nav aria-label={label} className="bg-secondary mb-6 flex rounded-xl p-1">
      {segments.map((segment) => (
        <GroupLink
          key={segment.href}
          href={segment.href}
          aria-current={segment.active ? "page" : undefined}
          className={cn(
            "focus-visible:ring-ring flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors duration-200 focus-visible:ring-2 focus-visible:outline-none",
            segment.active
              ? "bg-primary text-primary-foreground shadow-raised"
              : "text-secondary-foreground hover:bg-background/40",
          )}
        >
          <span className="truncate">{segment.label}</span>
          {segment.count !== undefined ? (
            <span className="tabular-nums">· {segment.count}</span>
          ) : null}
        </GroupLink>
      ))}
    </nav>
  );
}
