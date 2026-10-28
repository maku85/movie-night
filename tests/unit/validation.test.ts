import { describe, expect, it } from "vitest";
import {
  auditQuerySchema,
  avatarSchema,
  cancelSchema,
  chooseSchema,
  drawSchema,
  historyQuerySchema,
  postponeSchema,
  profilePatchSchema,
  settingsSchema,
  watchedSchema,
} from "@/lib/validation/api";
import {
  deckFiltersOf,
  deckFiltersSchema,
  parseCatalogQueryLeniently,
  surpriseOrderSchema,
} from "@/lib/validation/catalog";

describe("drawSchema", () => {
  it("accepts an empty body and turns an ISO date into a Date", () => {
    expect(drawSchema.parse({})).toEqual({});
    const parsed = drawSchema.parse({ scheduledFor: "2026-03-05T21:00:00+01:00" });
    expect(parsed.scheduledFor?.toISOString()).toBe("2026-03-05T20:00:00.000Z");
    expect(drawSchema.parse({ scheduledFor: "2026-03-05T20:00:00Z" }).scheduledFor).toBeInstanceOf(
      Date,
    );
  });

  it("rejects dates that are not ISO 8601 with an offset", () => {
    for (const scheduledFor of [
      "tomorrow",
      "2026-03-05",
      "2026-03-05T21:00:00",
      1772740800000,
      "",
    ]) {
      expect(drawSchema.safeParse({ scheduledFor }).success, String(scheduledFor)).toBe(false);
    }
  });
});

describe("drawSchema absentIds", () => {
  it("accepts a list of member ids and rejects anything else", () => {
    const id = "6f1c0f0e-8a52-4a53-9d0e-0a4b1b7b2c11";
    expect(drawSchema.parse({ absentIds: [id] }).absentIds).toEqual([id]);
    expect(drawSchema.safeParse({ absentIds: ["x"] }).success).toBe(false);
    expect(drawSchema.parse({ excludedGenreIds: [27] }).excludedGenreIds).toEqual([27]);
    expect(drawSchema.safeParse({ excludedGenreIds: ["horror"] }).success).toBe(false);
  });
});

describe("drawSchema maxRuntime", () => {
  it("accepts whole minutes between 30 and 600", () => {
    expect(drawSchema.parse({ maxRuntime: 90 }).maxRuntime).toBe(90);
    for (const maxRuntime of [29, 601, 90.5, "90"]) {
      expect(drawSchema.safeParse({ maxRuntime }).success, String(maxRuntime)).toBe(false);
    }
  });
});

describe("chooseSchema", () => {
  it("needs a positive integer TMDB id", () => {
    expect(chooseSchema.safeParse({ tmdbId: 157336 }).success).toBe(true);
    for (const tmdbId of [0, -1, 1.5, "157336", null, undefined]) {
      expect(chooseSchema.safeParse({ tmdbId }).success, String(tmdbId)).toBe(false);
    }
  });
});

describe("postponeSchema", () => {
  it("needs a date and accepts an optional reason", () => {
    expect(
      postponeSchema.parse({ scheduledFor: "2026-03-12T20:00:00Z", reason: "  Anna è via " }),
    ).toMatchObject({
      reason: "Anna è via",
    });
    for (const body of [
      {},
      { scheduledFor: "domani" },
      { scheduledFor: "2026-03-12T20:00:00Z", reason: "x".repeat(501) },
    ]) {
      expect(postponeSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("watchedSchema", () => {
  it("accepts an empty body or a date with an offset", () => {
    expect(watchedSchema.parse({})).toEqual({});
    expect(
      watchedSchema.parse({ watchedAt: "2026-03-12T22:30:00+01:00" }).watchedAt,
    ).toBeInstanceOf(Date);
    expect(watchedSchema.safeParse({ watchedAt: "ieri" }).success).toBe(false);
  });
});

describe("cancelSchema", () => {
  it("requires an explicit confirmation; the reason is optional", () => {
    expect(cancelSchema.parse({ confirm: true, reason: "  Rinviamo  " })).toEqual({
      confirm: true,
      reason: "Rinviamo",
    });
    expect(cancelSchema.parse({ confirm: true })).toEqual({ confirm: true });
    for (const body of [
      { reason: "ok" },
      { confirm: false, reason: "ok" },
      { confirm: "true", reason: "ok" },
      { confirm: 1, reason: "ok" },
      { confirm: true, reason: "x".repeat(501) },
    ]) {
      expect(cancelSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("historyQuerySchema", () => {
  it("defaults and bounds the pagination, reading strings from the URL", () => {
    expect(historyQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(historyQuerySchema.parse({ page: "3", pageSize: "50" })).toEqual({
      page: 3,
      pageSize: 50,
    });
    for (const body of [
      { page: "0" },
      { page: "-1" },
      { pageSize: "51" },
      { pageSize: "abc" },
      { page: "1.5" },
    ]) {
      expect(historyQuerySchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("settingsSchema", () => {
  it("accepts any subset of the editable fields", () => {
    expect(settingsSchema.parse({ includeRentals: true })).toEqual({ includeRentals: true });
    expect(
      settingsSchema.parse({
        selectionMethod: "UNIFORM",
        screeningDayOfWeek: 4,
        screeningTime: "21:00",
      }),
    ).toBeTruthy();
    expect(settingsSchema.parse({ screeningDayOfWeek: null, screeningTime: null })).toEqual({
      screeningDayOfWeek: null,
      screeningTime: null,
    });
  });

  it("refuses an empty change and values out of range", () => {
    for (const body of [
      {},
      { selectionMethod: "RANDOM" },
      { includeRentals: "yes" },
      { screeningDayOfWeek: 0 },
      { screeningDayOfWeek: 8 },
      { screeningDayOfWeek: 1.5 },
      { screeningTime: "25:00" },
      { screeningTime: "9:00" },
      { screeningTime: "21:60" },
      { screeningTime: "21h" },
    ]) {
      expect(settingsSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("auditQuerySchema", () => {
  it("defaults and bounds the pagination", () => {
    expect(auditQuerySchema.parse({})).toEqual({ page: 1, pageSize: 30 });
    expect(auditQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
  });
});

describe("the catalog query and the deck filters", () => {
  it("accepts view=cards and drops any other view instead of failing the page", () => {
    expect(parseCatalogQueryLeniently({ view: "cards", genre: "878" })).toMatchObject({
      view: "cards",
      genre: 878,
    });
    expect(parseCatalogQueryLeniently({ view: "carousel", genre: "878" })).toEqual({
      page: 1,
      genre: 878,
    });
  });

  it("the deck takes the filters TMDB can apply and leaves out the text search, the page and the view", () => {
    const query = parseCatalogQueryLeniently({
      q: "dune",
      page: "3",
      view: "cards",
      genre: "878",
      year: "2021",
      sort: "newest",
      minRating: "7",
      maxRuntime: "120",
      language: "en",
    });
    expect(deckFiltersOf(query)).toEqual({
      genre: 878,
      year: 2021,
      sort: "newest",
      minRating: 7,
      maxRuntime: 120,
      language: "en",
    });
    expect(deckFiltersOf(parseCatalogQueryLeniently({ q: "dune" }))).toEqual({});
  });

  it("the surprise order is a sort of the deck, and the start that comes back from the client is bounded", () => {
    expect(parseCatalogQueryLeniently({ sort: "surprise" }).sort).toBe("surprise");
    expect(deckFiltersSchema.parse({ sort: "surprise" })).toEqual({ sort: "surprise" });
    expect(surpriseOrderSchema.safeParse({ start: 3, total: 12 }).success).toBe(true);
    for (const bad of [
      { start: 0, total: 5 },
      { start: 11, total: 5 },
      { start: 2.5, total: 5 },
      { start: 2, total: 501 },
      { start: 2 },
    ]) {
      expect(surpriseOrderSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("the deck refuses filters the catalog would refuse", () => {
    for (const bad of [{ genre: 0 }, { minRating: 10 }, { language: "english" }, { sort: "x" }]) {
      expect(deckFiltersSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("avatar", () => {
  it("takes a known colour and a well-formed creature seed, each or null", () => {
    expect(avatarSchema.parse({ avatarColor: "blue", avatarCreature: "k3f9a2zq" })).toEqual({
      avatarColor: "blue",
      avatarCreature: "k3f9a2zq",
    });
    expect(avatarSchema.parse({ avatarColor: null, avatarCreature: null })).toEqual({
      avatarColor: null,
      avatarCreature: null,
    });
    for (const avatarColor of ["#ff0000", "Blue", "", 3]) {
      expect(
        avatarSchema.safeParse({ avatarColor, avatarCreature: null }).success,
        String(avatarColor),
      ).toBe(false);
    }
    for (const avatarCreature of ["abc", "UPPERCASE1", "<svg/>", "x".repeat(13), ""]) {
      expect(
        avatarSchema.safeParse({ avatarColor: null, avatarCreature }).success,
        avatarCreature,
      ).toBe(false);
    }
    expect(avatarSchema.safeParse({}).success).toBe(false);
  });

  it("the profile PATCH takes any of the fields but not none", () => {
    expect(profilePatchSchema.safeParse({ avatarColor: "red" }).success).toBe(true);
    expect(profilePatchSchema.safeParse({ avatarCreature: "k3f9a2zq" }).success).toBe(true);
    expect(profilePatchSchema.safeParse({ avatarCreature: null }).success).toBe(true);
    expect(profilePatchSchema.safeParse({ displayName: "Anna" }).success).toBe(true);
    expect(profilePatchSchema.safeParse({}).success).toBe(false);
    expect(profilePatchSchema.safeParse({ displayName: "  " }).success).toBe(false);
  });
});
