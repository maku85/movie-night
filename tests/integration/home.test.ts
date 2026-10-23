import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { groupProviders } from "@/lib/db/schema";
import { getHomeScreening } from "@/services/home-service";
import { chooseMovie } from "@/services/selection-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import { resetDb, setupGroup } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();
beforeEach(() => resetDb(db));
afterAll(() => pool.end());

describe("home screening", () => {
  it("shows an empty state before a movie is selected", async () => {
    const { admin } = await setupGroup(db);
    const tmdb = createFakeTmdb([]);
    expect(await getHomeScreening(db, tmdb.client, admin)).toBeNull();
  });

  it("shows the selected movie with matching streaming offers", async () => {
    const { groupId, admin } = await setupGroup(db);
    await db
      .insert(groupProviders)
      .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
    const tmdb = createFakeTmdb([{ summary: summary(1, "Dune"), offers: [flatrate(NETFLIX)] }]);
    const selected = await chooseMovie(db, tmdb.client, admin, { tmdbId: 1 }, { now: new Date() });
    expect(selected.outcome).toBe("SELECTED");

    const home = await getHomeScreening(db, tmdb.client, admin);
    expect(home?.screening.title).toBe("Dune");
    expect(home?.offers).toEqual([flatrate(NETFLIX)]);
    expect(home?.availabilityUnknown).toBe(false);
  });
});
