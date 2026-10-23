import { describe, expect, it } from "vitest";
import { screeningShareText } from "@/lib/share";

describe("screeningShareText", () => {
  const scheduledFor = new Date("2026-03-05T20:00:00Z");

  it("says when, what and where", () => {
    expect(
      screeningShareText({
        title: "Dune",
        scheduledFor,
        providerNames: ["Netflix", "Prime Video"],
      }),
    ).toBe("Giovedì 5 marzo alle 21:00 guardiamo «Dune» — su Netflix e Prime Video");
  });

  it("leaves out the services when none is known", () => {
    expect(screeningShareText({ title: "Dune", scheduledFor, providerNames: [] })).toBe(
      "Giovedì 5 marzo alle 21:00 guardiamo «Dune»",
    );
  });

  it("leaves out the date when it is not set", () => {
    expect(
      screeningShareText({ title: "Dune", scheduledFor: null, providerNames: ["Netflix"] }),
    ).toBe("Guardiamo «Dune» — su Netflix");
  });
});
