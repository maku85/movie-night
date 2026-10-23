import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  headingLevel = 2,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  /** 1 when the state is the whole page (error, not found), 2 when it sits under a page title. */
  headingLevel?: 1 | 2;
  /** The next step: a button or a link. */
  children?: ReactNode;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className="border-border bg-card flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      <span className="bg-primary/15 text-primary flex size-16 items-center justify-center rounded-full">
        <Icon aria-hidden className="size-8" />
      </span>
      <Heading className="text-section">{title}</Heading>
      <p className="text-muted-foreground max-w-sm text-sm">{description}</p>
      {children ? <div className="mt-2">{children}</div> : null}
    </div>
  );
}
