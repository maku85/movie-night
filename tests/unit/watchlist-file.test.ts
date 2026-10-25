import { describe, expect, it } from "vitest";
import { importSummary } from "@/components/movies/watchlist-transfer";
import { importBatchSchema, watchlistFileSchema } from "@/lib/validation/watchlist-file";

const valid = {
  format: "movie-night-watchlist",
  version: 1,
  exportedAt: "2026-03-01T10:00:00.000Z",
  movies: [{ tmdbId: 1, title: "Dune", year: 2021 }, { tmdbId: 2 }],
};

describe("watchlistFileSchema", () => {
  it("accepts an exported file and a file with only ids", () => {
    expect(watchlistFileSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ["another format", { ...valid, format: "other" }],
    ["another version", { ...valid, version: 2 }],
    ["a non-numeric id", { ...valid, movies: [{ tmdbId: "1" }] }],
    ["a negative id", { ...valid, movies: [{ tmdbId: -1 }] }],
    ["an array", []],
  ])("rejects %s", (_name, value) => {
    expect(watchlistFileSchema.safeParse(value).success).toBe(false);
  });

  it("rejects more movies than the cap", () => {
    const movies = Array.from({ length: 501 }, (_, i) => ({ tmdbId: i + 1 }));
    expect(watchlistFileSchema.safeParse({ ...valid, movies }).success).toBe(false);
  });
});

describe("importBatchSchema", () => {
  it("limits a request to one batch", () => {
    expect(importBatchSchema.safeParse({ tmdbIds: [] }).success).toBe(false);
    expect(importBatchSchema.safeParse({ tmdbIds: [1, 2] }).success).toBe(true);
    expect(
      importBatchSchema.safeParse({ tmdbIds: Array.from({ length: 21 }, (_, i) => i + 1) }).success,
    ).toBe(false);
  });
});

describe("importSummary", () => {
  it("lists only what happened, in the singular or plural", () => {
    expect(
      importSummary([
        { tmdbId: 1, status: "ADDED" },
        { tmdbId: 2, status: "ADDED" },
        { tmdbId: 3, status: "SKIPPED" },
      ]),
    ).toBe("2 aggiunti, 1 non proponibile ora");
  });
});
