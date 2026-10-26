import { cn } from "cn";
import { Creature } from "@/components/ui/creature";
import { avatarClass } from "@/lib/avatar-colors";
import { initialsOf } from "@/lib/format";

const SIZES = {
  sm: "size-6 text-[0.6875rem]",
  md: "size-8 text-xs",
  lg: "size-14 text-lg",
} as const;

/** Initials on the group colour. Decorative: the name is always written next to it. */
export function MemberAvatar({
  name,
  color,
  creature,
  size = "md",
  className,
}: {
  name: string;
  /** The person's chosen colour; without one, the group colour. */
  color?: string | null;
  /** The person's creature seed; without one, their initials. */
  creature?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
        avatarClass(color),
        SIZES[size],
        className,
      )}
    >
      {creature ? <Creature seed={creature} /> : initialsOf(name)}
    </span>
  );
}

/** Overlapping avatars with the full names for assistive technology and on hover. */
export function AvatarStack({
  names,
  looks = [],
  max = 3,
}: {
  names: readonly string[];
  /** Parallel to `names`: each person's colour and creature. */
  looks?: readonly { avatarColor?: string | null; avatarCreature?: string | null }[];
  max?: number;
}) {
  if (names.length === 0) {
    return null;
  }
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <span className="inline-flex items-center" title={names.join(", ")}>
      <span className="flex -space-x-1.5">
        {shown.map((name, index) => (
          <MemberAvatar
            key={name}
            name={name}
            color={looks[index]?.avatarColor}
            creature={looks[index]?.avatarCreature}
            size="sm"
            className="ring-card ring-2"
          />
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
