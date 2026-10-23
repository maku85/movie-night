import { Clapperboard } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";

const tones: StatusTone[] = ["success", "warning", "info", "destructive", "neutral"];

function classesOf(tone: StatusTone, className?: string) {
  const html = renderToStaticMarkup(
    <StatusBadge tone={tone} icon={Clapperboard} className={className}>
      Stato
    </StatusBadge>,
  );
  return (html.match(/<span[^>]*class="([^"]*)"/)?.[1] ?? "").split(" ");
}

describe("StatusBadge", () => {
  it.each(tones)("keeps the text-meta size next to the %s colour", (tone) => {
    const classes = classesOf(tone);
    expect(classes).toContain("text-meta");
    expect(classes.filter((c) => c.startsWith("text-") && c !== "text-meta")).not.toHaveLength(0);
  });

  it("keeps text-meta when the caller passes a class", () => {
    expect(classesOf("info", "shrink-0")).toEqual(
      expect.arrayContaining(["text-meta", "shrink-0"]),
    );
  });
});
