import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { movies } from "@/lib/db/schema";
import { upsertMovieSummaries } from "@/services/movie-service";
import { summary } from "./fake-tmdb";
import { resetDb } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

describe("upsertMovieSummaries under concurrency", () => {
  it("does not deadlock when simultaneous searches return the same movies in different orders", async () => {
    const list = Array.from({ length: 40 }, (_, i) => summary(1000 + i, `Movie ${i}`));
    await upsertMovieSummaries(db, list, new Date());

    const shuffled = (seed: number) =>
      [...list].sort((a, b) => ((a.tmdbId * seed) % 97) - ((b.tmdbId * seed) % 97));
    const results = await Promise.allSettled(
      Array.from({ length: 24 }, (_, i) =>
        upsertMovieSummaries(db, i % 2 === 0 ? [...list].reverse() : shuffled(i + 3), new Date()),
      ),
    );

    const failures = results.filter((r) => r.status === "rejected");
    expect(
      failures.map((f) => String((f as PromiseRejectedResult).reason?.cause?.code ?? f)),
    ).toEqual([]);
    expect(await db.select().from(movies)).toHaveLength(40);
  });
});
