import { cn } from "cn";
import { initialsOf } from "@/lib/format";

const SIZES = {
  sm: "size-6 text-[0.6875rem]",
  md: "size-8 text-xs",
  lg: "size-14 text-lg",
} as const;

/** Initials on the group colour. Decorative: the name is always written next to it. */
export function MemberAvatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-group text-group-foreground inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
        SIZES[size],
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

/** Overlapping avatars with the full names for assistive technology and on hover. */
export function AvatarStack({ names, max = 3 }: { names: readonly string[]; max?: number }) {
  if (names.length === 0) {
    return null;
  }
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <span className="inline-flex items-center" title={names.join(", ")}>
      <span className="flex -space-x-1.5">
        {shown.map((name) => (
          <MemberAvatar key={name} name={name} size="sm" className="ring-card ring-2" />
        ))}
      </span>
      {rest > 0 ? (
        <span aria-hidden className="text-muted-foreground text-meta ml-1.5">
          +{rest}
        </span>
      ) : null}
    </span>
  );
}
