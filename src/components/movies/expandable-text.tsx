const CLAMP_FROM = 200;

/**
 * Four lines, then "Leggi tutto". It is a native `<details>` with no body: the paragraph above
 * lifts its clamp while the details are open, so it works without JavaScript.
 */
export function ExpandableText({ text }: { text: string }) {
  const long = text.length > CLAMP_FROM;
  return (
    <div className="has-[details[open]]:[&>p]:line-clamp-none">
      <p className={long ? "line-clamp-4 leading-relaxed" : "leading-relaxed"}>{text}</p>
      {long ? (
        <details className="group">
          <summary className="text-primary focus-visible:ring-ring -ml-2 inline-flex min-h-11 cursor-pointer list-none items-center rounded-lg px-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Leggi tutto</span>
            <span className="hidden group-open:inline">Mostra meno</span>
          </summary>
        </details>
      ) : null}
    </div>
  );
}
