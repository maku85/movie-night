"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A plot cut after a few lines, with a button to read the rest. The button appears only when the
 * text is really cut at the current width, which no character count can tell: it is measured, and
 * measured again when the card is resized. It sits above the card's stretched link (`z-10`).
 */
export function ClampedPlot({ text, english = false }: { text: string; english?: boolean }) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [cut, setCut] = useState(false);

  useLayoutEffect(() => {
    const element = paragraph.current;
    if (!element || expanded) {
      return;
    }
    const measure = () => setCut(element.scrollHeight - element.clientHeight > 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded]);

  return (
    <div>
      <p ref={paragraph} className={cn("text-sm", !expanded && "line-clamp-3 sm:line-clamp-4")}>
        <span lang={english ? "en" : undefined}>{text}</span>
        {english ? <span className="italic"> (in inglese)</span> : null}
      </p>
      {cut || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="text-primary focus-visible:ring-ring relative z-10 -ml-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
        >
          {expanded ? "Mostra meno" : "Leggi tutto"}
        </button>
      ) : null}
    </div>
  );
}
