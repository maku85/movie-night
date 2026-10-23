import { cn } from "cn";
import type { LucideIcon } from "lucide-react";

const TONES = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
  destructive: "bg-destructive/16 text-destructive",
  neutral: "bg-secondary text-secondary-foreground",
} as const;

export type StatusTone = keyof typeof TONES;

/** A state shown with an icon and a word as well as a colour, so colour is never the only signal. */
export function StatusBadge({
  tone,
  icon: Icon,
  children,
  className,
}: {
  tone: StatusTone;
  icon: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      data-slot="status-badge"
      data-tone={tone}
      // `text-meta` stays outside `cn`: it would take the custom size for a colour and drop it.
      className={`text-meta ${cn(
        "inline-flex w-fit max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium",
        TONES[tone],
        className,
      )}`}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span>{children}</span>
    </span>
  );
}
