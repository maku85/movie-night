import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  headingLevel = 2,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  /** 1 when the state is the whole page (error, not found), 2 when it sits under a page title. */
  headingLevel?: 1 | 2;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className="border-border bg-card flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      <Icon aria-hidden className="text-muted-foreground size-10" />
      <Heading className="text-lg font-medium">{title}</Heading>
      <p className="text-muted-foreground max-w-sm text-sm">{description}</p>
    </div>
  );
}
