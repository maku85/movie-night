import { describe, expect, it } from "vitest";
import { mainProviderId, screeningShareText, whatsappShareUrl } from "@/lib/share";
import type { Offer } from "@/lib/tmdb/types";

describe("screeningShareText", () => {
  const scheduledFor = new Date("2026-03-05T20:00:00Z");

  it("says when, what and where", () => {
    expect(
      screeningShareText({
        title: "Dune",
        scheduledFor,
        providerNames: ["Netflix", "Prime Video"],
        timeZone: "Europe/Rome",
      }),
    ).toBe("Giovedì 5 marzo alle 21:00 guardiamo «Dune» — su Netflix e Prime Video");
  });

  it("leaves out the services when none is known", () => {
    expect(
      screeningShareText({
        title: "Dune",
        scheduledFor,
        providerNames: [],
        timeZone: "Europe/Rome",
      }),
    ).toBe("Giovedì 5 marzo alle 21:00 guardiamo «Dune»");
  });

  it("leaves out the date when it is not set", () => {
    expect(
      screeningShareText({
        title: "Dune",
        scheduledFor: null,
        providerNames: ["Netflix"],
        timeZone: "Europe/Rome",
      }),
    ).toBe("Guardiamo «Dune» — su Netflix");
  });
});

describe("mainProviderId", () => {
  const offer = (providerId: number, monetizationType: Offer["monetizationType"]): Offer => ({
    providerId,
    monetizationType,
  });

  it("prefers a service that includes the movie in a subscription", () => {
    expect(mainProviderId([offer(1, "rent"), offer(2, "flatrate"), offer(3, "flatrate")])).toBe(2);
  });

  it("falls back to the first service", () => {
    expect(mainProviderId([offer(1, "rent"), offer(2, "buy")])).toBe(1);
  });

  it("is null without offers", () => {
    expect(mainProviderId([])).toBeNull();
  });
});

describe("whatsappShareUrl", () => {
  it("carries the text and the link, encoded", () => {
    const href = whatsappShareUrl("Guardiamo «Dune» & altro", "https://app.example");
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(href.slice("https://wa.me/?text=".length))).toBe(
      "Guardiamo «Dune» & altro\nhttps://app.example",
    );
  });
});
