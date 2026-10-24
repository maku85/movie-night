import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupProviders,
  groupSettings,
  groups,
  invitations,
  memberships,
  movieAvailabilityCache,
  movieAvailabilityChecks,
  movies,
  screenings,
  watchlistEntries,
} from "@/lib/db/schema";
import {
  addMember,
  createGroup,
  createMovie,
  createProfile,
  createScreening,
  expectPgError,
  resetDb,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

describe("groups", () => {
  it("accepts a second group", async () => {
    await createGroup(db, "First");
    await expect(createGroup(db, "Second")).resolves.toMatchObject({ slug: "second" });
  });

  it("rejects a repeated slug, but not a repeated name", async () => {
    await createGroup(db, "First");
    await expectPgError(db.insert(groups).values({ name: "Other", slug: "first" }), "23505");
    await expect(
      db.insert(groups).values({ name: "First", slug: "first-2" }),
    ).resolves.toBeDefined();
  });
});

describe("memberships", () => {
  it("rejects a duplicate membership", async () => {
    const group = await createGroup(db);
    const profile = await createProfile(db);
    await addMember(db, group.id, profile.id);
    await expectPgError(addMember(db, group.id, profile.id), "23505");
  });
});

describe("screenings", () => {
  async function setup() {
    const group = await createGroup(db);
    const [a, b, c] = await Promise.all([
      createMovie(db, "A"),
      createMovie(db, "B"),
      createMovie(db, "C"),
    ]);
    return { group, a, b, c };
  }

  it("allows only one SELECTED or POSTPONED screening per group", async () => {
    const { group, a, b } = await setup();
    await createScreening(db, { groupId: group.id, movieId: a.id, status: "SELECTED" });
    await expectPgError(
      createScreening(db, { groupId: group.id, movieId: b.id, status: "SELECTED" }),
      "23505",
    );
    await expectPgError(
      createScreening(db, { groupId: group.id, movieId: b.id, status: "POSTPONED" }),
      "23505",
    );
  });

  it("allows a new active screening once the previous one is resolved", async () => {
    const { group, a, b } = await setup();
    const first = await createScreening(db, { groupId: group.id, movieId: a.id });
    await db.update(screenings).set({ status: "CANCELLED" }).where(eq(screenings.id, first.id));
    await createScreening(db, { groupId: group.id, movieId: b.id });
  });

  it("keeps any number of historical screenings next to an active one", async () => {
    const { group, a, b, c } = await setup();
    const now = new Date();
    await createScreening(db, {
      groupId: group.id,
      movieId: a.id,
      status: "WATCHED",
      watchedAt: now,
    });
    await createScreening(db, { groupId: group.id, movieId: b.id, status: "CANCELLED" });
    await createScreening(db, { groupId: group.id, movieId: c.id, status: "SELECTED" });
  });

  it("never lets a movie be watched twice", async () => {
    const { group, a } = await setup();
    const now = new Date();
    await createScreening(db, {
      groupId: group.id,
      movieId: a.id,
      status: "WATCHED",
      watchedAt: now,
    });
    await expectPgError(
      createScreening(db, { groupId: group.id, movieId: a.id, status: "WATCHED", watchedAt: now }),
      "23505",
    );
  });

  it("requires watched_at exactly when the status is WATCHED", async () => {
    const { group, a, b } = await setup();
    await expectPgError(
      createScreening(db, { groupId: group.id, movieId: a.id, status: "WATCHED" }),
      "23514",
    );
    await expectPgError(
      createScreening(db, {
        groupId: group.id,
        movieId: b.id,
        status: "SELECTED",
        watchedAt: new Date(),
      }),
      "23514",
    );
  });
});

describe("watchlist entries", () => {
  it("rejects entries from people who are not members", async () => {
    const group = await createGroup(db);
    const stranger = await createProfile(db, "Stranger");
    const movie = await createMovie(db);
    await expectPgError(
      db.insert(watchlistEntries).values({
        groupId: group.id,
        profileId: stranger.id,
        movieId: movie.id,
      }),
      "23503",
    );
  });

  it("rejects the same proposal twice", async () => {
    const group = await createGroup(db);
    const profile = await createProfile(db);
    await addMember(db, group.id, profile.id);
    const movie = await createMovie(db);
    const values = { groupId: group.id, profileId: profile.id, movieId: movie.id };
    await db.insert(watchlistEntries).values(values);
    await expectPgError(db.insert(watchlistEntries).values(values), "23505");
  });

  it("removes a member's proposals when the membership is deleted", async () => {
    const group = await createGroup(db);
    const marco = await createProfile(db, "Marco");
    const anna = await createProfile(db, "Anna");
    const marcoMembership = await addMember(db, group.id, marco.id);
    await addMember(db, group.id, anna.id);
    const movie = await createMovie(db);
    await db.insert(watchlistEntries).values([
      { groupId: group.id, profileId: marco.id, movieId: movie.id },
      { groupId: group.id, profileId: anna.id, movieId: movie.id },
    ]);

    await db.delete(memberships).where(eq(memberships.id, marcoMembership.id));

    const remaining = await db.select().from(watchlistEntries);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].profileId).toBe(anna.id);
  });
});

describe("group settings", () => {
  it("applies the documented defaults", async () => {
    const group = await createGroup(db);
    const [settings] = await db
      .select()
      .from(groupSettings)
      .where(eq(groupSettings.groupId, group.id));
    expect(settings).toMatchObject({
      selectionMethod: "WEIGHTED",
      timezone: "Europe/Rome",
      countryCode: "IT",
      includeRentals: false,
      screeningDayOfWeek: null,
      screeningTime: null,
    });
  });

  it("accepts a screening day and time together", async () => {
    const group = await createGroup(db);
    await db
      .update(groupSettings)
      .set({ screeningDayOfWeek: 5, screeningTime: "21:00" })
      .where(eq(groupSettings.groupId, group.id));
  });

  it("rejects a day outside 1-7", async () => {
    const group = await createGroup(db);
    for (const day of [0, 8]) {
      await expectPgError(
        db
          .update(groupSettings)
          .set({ screeningDayOfWeek: day, screeningTime: "21:00" })
          .where(eq(groupSettings.groupId, group.id)),
        "23514",
      );
    }
  });

  it("rejects a day without a time and a time without a day", async () => {
    const group = await createGroup(db);
    await expectPgError(
      db
        .update(groupSettings)
        .set({ screeningDayOfWeek: 4 })
        .where(eq(groupSettings.groupId, group.id)),
      "23514",
    );
    await expectPgError(
      db
        .update(groupSettings)
        .set({ screeningTime: "21:00" })
        .where(eq(groupSettings.groupId, group.id)),
      "23514",
    );
  });

  it("allows only one settings row per group", async () => {
    const group = await createGroup(db);
    await expectPgError(db.insert(groupSettings).values({ groupId: group.id }), "23505");
  });
});

describe("uniqueness rules", () => {
  it("rejects a duplicated invitation token hash", async () => {
    const group = await createGroup(db);
    const admin = await createProfile(db);
    const values = {
      groupId: group.id,
      tokenHash: "same-hash",
      createdBy: admin.id,
      expiresAt: new Date(Date.now() + 1000),
    };
    await db.insert(invitations).values(values);
    await expectPgError(db.insert(invitations).values(values), "23505");
  });

  it("rejects a duplicated provider for a group", async () => {
    const group = await createGroup(db);
    const values = { groupId: group.id, tmdbProviderId: 8, providerName: "Netflix" };
    await db.insert(groupProviders).values(values);
    await expectPgError(db.insert(groupProviders).values(values), "23505");
  });

  it("rejects a duplicated TMDB id", async () => {
    const movie = await createMovie(db);
    await expectPgError(
      db
        .insert(movies)
        .values({ tmdbId: movie.tmdbId, title: "Duplicate", originalTitle: "Duplicate" }),
      "23505",
    );
  });

  it("rejects duplicated availability offers and checks", async () => {
    const movie = await createMovie(db);
    const now = new Date();
    const offer = {
      movieId: movie.id,
      region: "IT",
      providerId: 8,
      monetizationType: "flatrate",
      checkedAt: now,
      expiresAt: now,
    };
    await db.insert(movieAvailabilityCache).values(offer);
    await expectPgError(db.insert(movieAvailabilityCache).values(offer), "23505");

    const check = {
      movieId: movie.id,
      region: "IT",
      hasOffers: false,
      checkedAt: now,
      expiresAt: now,
    };
    await db.insert(movieAvailabilityChecks).values(check);
    await expectPgError(db.insert(movieAvailabilityChecks).values(check), "23505");
  });
});
