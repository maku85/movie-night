/**
 * Horizontal bars for a ranking. The number is always written next to the name: the bar is only a
 * glance and is hidden from assistive technology.
 */
export function StatBars({
  items,
  unit,
}: {
  items: readonly { key: string; name: string; count: number; note?: string }[];
  /** "film", "serate"… as [singular, plural]. */
  unit: readonly [string, string];
}) {
  const max = Math.max(...items.map((item) => item.count), 1);
  return (
    <ol className="grid gap-3">
      {items.map((item) => (
        <li key={item.key} className="grid gap-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="min-w-0 font-medium break-words">{item.name}</span>
            <span className="text-muted-foreground tabular-nums">
              {`${item.count} ${item.count === 1 ? unit[0] : unit[1]}`}
              {item.note ? ` · ${item.note}` : ""}
            </span>
          </div>
          <div aria-hidden className="bg-muted h-2 overflow-hidden rounded-full">
            <div
              className="bg-primary h-full rounded-full"
              style={{ width: `${Math.max((item.count / max) * 100, 2)}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}
