import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { groupProviders } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { setFeature } from "@/services/feature-service";
import { updateAvatar } from "@/services/profile-service";
import { markScreeningWatched } from "@/services/screening-service";
import { drawMovie } from "@/services/selection-service";
import { getMemberProfile, getMyListStats } from "@/services/stats-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import {
  addMember,
  addMemberProfile,
  createGroup,
  createProfile,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");

describe("getMyListStats", () => {
  it("counts only the viewer's own proposals, leaves out watched movies and counts them apart", async () => {
    const { groupId, admin } = await setupGroup(db);
    await db
      .insert(groupProviders)
      .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    const fake = createFakeTmdb(
      [1, 2, 3].map((id) => ({
        summary: summary(id, `Film ${id}`),
        offers: [flatrate(NETFLIX)],
        runtimeMinutes: 100,
      })),
    );
    const propose = (actor: typeof admin, id: number) =>
      addToWatchlist(db, fake.client, actor, id, { now: NOW });
    await propose(anna.actor, 1);
    await propose(anna.actor, 2);
    await propose(admin, 3);

    expect(await getMyListStats(db, anna.actor)).toMatchObject({
      movies: 2,
      watched: 0,
      totalMinutes: 200,
    });
    expect(await getMyListStats(db, admin)).toMatchObject({ movies: 1, totalMinutes: 100 });
  });

  it("moves a watched movie out of the list and into the count of the people who proposed it", async () => {
    const { groupId, admin } = await setupGroup(db);
    await db
      .insert(groupProviders)
      .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    const fake = createFakeTmdb(
      [1, 2].map((id) => ({
        summary: summary(id, `Film ${id}`),
        offers: [flatrate(NETFLIX)],
        runtimeMinutes: 100,
      })),
    );
    await addToWatchlist(db, fake.client, anna.actor, 1, { now: NOW });
    await addToWatchlist(db, fake.client, anna.actor, 2, { now: NOW });
    const outcome = await drawMovie(db, fake.client, admin, {}, { now: NOW });
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
    await markScreeningWatched(db, admin, outcome.screening.id, {}, { now: NOW });

    expect(await getMyListStats(db, anna.actor)).toMatchObject({ movies: 1, watched: 1 });
    expect(await getMyListStats(db, admin)).toMatchObject({ movies: 0, watched: 0 });
  });
});

describe("getMemberProfile", () => {
  async function world() {
    const { groupId, admin } = await setupGroup(db);
    await db
      .insert(groupProviders)
      .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
    const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
    const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
    const fake = createFakeTmdb([
      { summary: summary(1, "Film 1"), offers: [flatrate(NETFLIX)], runtimeMinutes: 100 },
    ]);
    await addToWatchlist(db, fake.client, anna.actor, 1, { now: NOW });
    return { groupId, admin, anna, marco };
  }

  it("shows a member's name, avatar and list numbers to the other members", async () => {
    const { anna, marco } = await world();
    await updateAvatar(db, anna.profile.id, { avatarColor: "blue", avatarCreature: "k3f9a2zq" });
    const profile = await getMemberProfile(db, marco.actor, anna.profile.id);
    expect(profile.member).toEqual({
      profileId: anna.profile.id,
      displayName: "Anna",
      avatarColor: "blue",
      avatarCreature: "k3f9a2zq",
    });
    expect(profile.stats).toMatchObject({ movies: 1, totalMinutes: 100 });
  });

  it("hides the numbers when proposals are anonymous, except from the member and the admins", async () => {
    const { admin, anna, marco } = await world();
    await setFeature(db, admin, "ANONYMOUS_PROPOSALS", { enabled: true });
    expect((await getMemberProfile(db, marco.actor, anna.profile.id)).stats).toBeNull();
    expect((await getMemberProfile(db, anna.actor, anna.profile.id)).stats?.movies).toBe(1);
    expect((await getMemberProfile(db, admin, anna.profile.id)).stats?.movies).toBe(1);
    expect((await getMemberProfile(db, marco.actor, marco.profile.id)).stats?.movies).toBe(0);
  });

  it("does not find a profile outside the group", async () => {
    const { anna } = await world();
    const other = await createGroup(db, "Altro");
    const stranger = await createProfile(db, "Estranea");
    await addMember(db, other.id, stranger.id);
    const error = await getMemberProfile(db, anna.actor, stranger.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("NOT_FOUND");
  });
});
