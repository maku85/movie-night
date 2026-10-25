import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupFeatures,
  groupProviders,
  memberships,
  watchlistDismissals,
  watchlistEntries,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { surprisePage, surpriseStart } from "@/lib/swipe-order";
import { setFeature } from "@/services/feature-service";
import { removeMember } from "@/services/membership-service";
import { updateSettings } from "@/services/settings-service";
import {
  dismissMovie,
  getSwipeDeck,
  likeMovie,
  listDismissed,
  restoreDismissed,
} from "@/services/swipe-service";
import { createFakeTmdb, flatrate, NETFLIX, PRIME, summary } from "./fake-tmdb";
import {
  addMemberProfile,
  createProfile,
  createScreening,
  raceAgainstOpenTransaction,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");

const titlesOf = (deck: Awaited<ReturnType<typeof getSwipeDeck>>) =>
  deck.cards.map((card) => card.title);

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

/** Ten movies on Netflix, in the order TMDB would rank them. */
async function setup({ featureOn = true }: { featureOn?: boolean } = {}) {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  const fake = createFakeTmdb(
    [1, 2, 3, 4].map((id) => ({
      summary: summary(id, `Film ${id}`),
      offers: [flatrate(NETFLIX)],
      runtimeMinutes: 100,
    })),
  );
  if (featureOn) {
    await setFeature(db, admin, "CATALOG_SWIPE", { enabled: true });
  }
  return { groupId, admin, anna, marco, fake };
}

type World = Awaited<ReturnType<typeof setup>>;

const deckOf = (world: World, who: "admin" | "anna" | "marco" = "anna", page = 1) =>
  getSwipeDeck(
    db,
    world.fake.client,
    who === "admin" ? world.admin : world[who].actor,
    { page },
    { now: NOW },
  );

async function movieIdOf(world: World, title: string) {
  const deck = await deckOf(world);
  const card = deck.cards.find((c) => c.title === title);
  if (!card) {
    throw new Error(`${title} is not in the deck`);
  }
  return card.movieId;
}

describe("the deck", () => {
  it("offers the eligible movies of the group's services, with where to watch them", async () => {
    const world = await setup();
    const deck = await deckOf(world);
    expect(titlesOf(deck)).toEqual(["Film 1", "Film 2", "Film 3", "Film 4"]);
    expect(deck.cards[0]).toMatchObject({ tmdbId: 1, providers: ["Netflix"], voteAverage: 7.5 });
    expect(deck.nextPage).toBeNull();
  });

  it("asks TMDB for the best rated first", async () => {
    const world = await setup();
    await deckOf(world);
    expect(world.fake.calls.discover[0]).toMatchObject({ sort: "rating", providerIds: [NETFLIX] });
  });

  it("asks TMDB with the catalog filters it was given, and the best rated first unless told otherwise", async () => {
    const world = await setup();
    await getSwipeDeck(
      db,
      world.fake.client,
      world.anna.actor,
      {
        page: 1,
        filters: { genre: 878, year: 2014, minRating: 7, maxRuntime: 120, language: "en" },
      },
      { now: NOW },
    );
    expect(world.fake.calls.discover[0]).toMatchObject({
      genreId: 878,
      year: 2014,
      minRating: 7,
      maxRuntimeMinutes: 120,
      language: "en",
      sort: "rating",
    });

    await getSwipeDeck(
      db,
      world.fake.client,
      world.anna.actor,
      { page: 1, filters: { sort: "newest" } },
      { now: NOW },
    );
    expect(world.fake.calls.discover.at(-1)).toMatchObject({ sort: "newest" });
  });

  it("does not trust the discover filter: what is not available on the group's services is dropped", async () => {
    const world = await setup();
    world.fake.add({
      summary: summary(5, "Only on Prime"),
      offers: [flatrate(PRIME)],
      runtimeMinutes: 100,
    });
    world.fake.discoverReturnsEverything();
    expect(titlesOf(await deckOf(world))).not.toContain("Only on Prime");
  });

  it("an availability check that fails never turns into a card", async () => {
    const world = await setup();
    world.fake.failWatchProvidersFor(2);
    expect(titlesOf(await deckOf(world))).toEqual(["Film 1", "Film 3", "Film 4"]);
  });

  it("skips what the group already watched or has selected", async () => {
    const world = await setup();
    const watched = await movieIdOf(world, "Film 1");
    const selected = await movieIdOf(world, "Film 2");
    await createScreening(db, {
      groupId: world.groupId,
      movieId: watched,
      status: "WATCHED",
      watchedAt: NOW,
    });
    await createScreening(db, { groupId: world.groupId, movieId: selected });
    expect(titlesOf(await deckOf(world))).toEqual(["Film 3", "Film 4"]);
  });

  it("skips what the member proposed, but not what others proposed", async () => {
    const world = await setup();
    await likeMovie(db, world.fake.client, world.anna.actor, 1, { now: NOW });
    await likeMovie(db, world.fake.client, world.marco.actor, 2, { now: NOW });
    expect(titlesOf(await deckOf(world, "anna"))).toEqual(["Film 2", "Film 3", "Film 4"]);
    expect(titlesOf(await deckOf(world, "marco"))).toEqual(["Film 1", "Film 3", "Film 4"]);
  });

  it("tells who else proposed a card, and that adding it raises its odds in a weighted draw", async () => {
    const world = await setup();
    await updateSettings(db, world.admin, { selectionMethod: "WEIGHTED" });
    await likeMovie(db, world.fake.client, world.anna.actor, 1, { now: NOW });
    await likeMovie(db, world.fake.client, world.marco.actor, 1, { now: NOW });
    await likeMovie(db, world.fake.client, world.marco.actor, 2, { now: NOW });

    const forAdmin = (await deckOf(world, "admin")).cards;
    const byTitle = (title: string) => forAdmin.find((card) => card.title === title);
    expect(byTitle("Film 1")).toMatchObject({ proposedBy: ["Anna", "Marco"], raisesOdds: true });
    expect(byTitle("Film 2")).toMatchObject({ proposedBy: ["Marco"], raisesOdds: true });
    expect(byTitle("Film 3")).toMatchObject({ proposedBy: [], raisesOdds: false });

    // Anna proposed Film 1 herself, so it is not in her deck; Film 2 shows only Marco.
    const forAnna = (await deckOf(world, "anna")).cards;
    expect(forAnna.find((card) => card.title === "Film 2")?.proposedBy).toEqual(["Marco"]);
    expect(forAnna.some((card) => card.title === "Film 1")).toBe(false);
  });

  it("counts the other proposers without naming them when proposals are anonymous", async () => {
    const world = await setup();
    await updateSettings(db, world.admin, { selectionMethod: "WEIGHTED" });
    await setFeature(db, world.admin, "ANONYMOUS_PROPOSALS", { enabled: true });
    await likeMovie(db, world.fake.client, world.marco.actor, 1, { now: NOW });
    const card = (await deckOf(world, "anna")).cards.find((c) => c.title === "Film 1");
    expect(card).toMatchObject({ proposedBy: [], hiddenProposers: 1, raisesOdds: true });
  });

  it("names the proposers but does not promise better odds when the draw is not weighted", async () => {
    const world = await setup();
    await updateSettings(db, world.admin, { selectionMethod: "UNIFORM" });
    await likeMovie(db, world.fake.client, world.marco.actor, 1, { now: NOW });
    const card = (await deckOf(world, "anna")).cards.find((c) => c.title === "Film 1");
    expect(card).toMatchObject({ proposedBy: ["Marco"], raisesOdds: false });
  });

  it("is empty, without asking TMDB, when no service is set up", async () => {
    const world = await setup();
    await db.delete(groupProviders);
    const deck = await deckOf(world);
    expect(deck).toEqual({ cards: [], nextPage: null });
    expect(world.fake.calls.discover).toHaveLength(0);
  });

  it("keeps looking through several pages when most are dropped, then says where to go on", async () => {
    const world = await setup();
    // 10 TMDB pages = 5 deck pages, and a request looks at four of them. Only the first and the
    // last page hold eligible movies; the ghosts are not on any service.
    const film = (id: number) => summary(id, `Film ${id}`);
    const ghost = (id: number) => summary(id, `Ghost ${id}`);
    world.fake.setDiscoverPages([
      [film(1)],
      [film(2)],
      ...[3, 4, 5, 6, 7, 8].map((n) => [ghost(100 + n)]),
      [film(3)],
      [film(4)],
    ]);
    const first = await deckOf(world, "anna", 1);
    expect(titlesOf(first)).toEqual(["Film 1", "Film 2"]);
    expect(first.nextPage).toBe(5);
    const last = await deckOf(world, "anna", 5);
    expect(titlesOf(last)).toEqual(["Film 3", "Film 4"]);
    expect(last.nextPage).toBeNull();
  });

  describe("the surprise order", () => {
    // Ten movies, two per deck page: five deck pages of the catalog, ranked by rating.
    async function tenMovies() {
      const world = await setup();
      for (const id of [5, 6, 7, 8, 9, 10]) {
        world.fake.add({
          summary: summary(id, `Film ${id}`),
          offers: [flatrate(NETFLIX)],
          runtimeMinutes: 100,
        });
      }
      world.fake.setDiscoverPages(
        Array.from({ length: 10 }, (_, i) => [summary(i + 1, `Film ${i + 1}`)]),
      );
      return world;
    }
    const surprise = { sort: "surprise" } as const;
    const seedOf = (world: World, now: Date) =>
      `${world.anna.actor.profileId}:${now.toISOString().slice(0, 10)}`;

    it("starts from a page of the member's day, reads on and wraps, with every movie once", async () => {
      const world = await tenMovies();
      const first = await getSwipeDeck(
        db,
        world.fake.client,
        world.anna.actor,
        { page: 1, filters: surprise },
        { now: NOW },
      );
      const start = surpriseStart(seedOf(world, NOW));
      expect(first.order).toEqual({ start, total: 5 });
      // The best rated first: TMDB is asked for the rating order, only from another page.
      expect(world.fake.calls.discover[0]).toMatchObject({ sort: "rating", page: 2 * start - 1 });

      // A request reads four deck pages; the fifth comes with the next one, then it ends.
      expect(first.nextPage).toBe(5);
      const last = await getSwipeDeck(
        db,
        world.fake.client,
        world.anna.actor,
        { page: first.nextPage ?? 0, filters: surprise, order: first.order },
        { now: NOW },
      );
      expect(last.nextPage).toBeNull();

      const expected = Array.from({ length: 5 }, (_, i) => ((start - 1 + i) % 5) + 1).flatMap(
        (deckPage) => [`Film ${2 * deckPage - 1}`, `Film ${2 * deckPage}`],
      );
      expect([...titlesOf(first), ...titlesOf(last)]).toEqual(expected);
      expect(new Set(expected).size).toBe(10);
    });

    it("keeps its starting page when the next request comes on another day", async () => {
      const world = await tenMovies();
      const first = await getSwipeDeck(
        db,
        world.fake.client,
        world.anna.actor,
        { page: 1, filters: surprise },
        { now: NOW },
      );
      const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
      const last = await getSwipeDeck(
        db,
        world.fake.client,
        world.anna.actor,
        { page: first.nextPage ?? 0, filters: surprise, order: first.order },
        { now: tomorrow },
      );
      expect(last.order).toEqual(first.order);
      expect(new Set([...titlesOf(first), ...titlesOf(last)]).size).toBe(10);
    });

    it("when the catalog is shorter than the start page, wraps to a page that exists", async () => {
      const world = await tenMovies();
      world.fake.setDiscoverPages([[summary(1, "Film 1")], [summary(2, "Film 2")]]);
      // A day on which this member's start is past the only page.
      let now = NOW;
      while (surpriseStart(seedOf(world, now)) === 1) {
        now = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      }
      const deck = await getSwipeDeck(
        db,
        world.fake.client,
        world.anna.actor,
        { page: 1, filters: surprise },
        { now },
      );
      expect(titlesOf(deck)).toEqual(["Film 1", "Film 2"]);
      expect(deck.nextPage).toBeNull();
      expect(deck.order).toEqual({ start: surpriseStart(seedOf(world, now)), total: 1 });
      expect(surprisePage(1, deck.order?.start ?? 1, 1)).toBe(1);
    });

    it("the other orders carry no start", async () => {
      const world = await tenMovies();
      expect((await deckOf(world)).order).toBeUndefined();
    });
  });

  it("stops asking once it has enough cards", async () => {
    const world = await setup();
    const pages = Array.from({ length: 8 }, (_, page) =>
      [0, 1, 2].map((n) => summary(1000 + page * 10 + n, `Extra ${page}-${n}`)),
    );
    for (const movie of pages.flat()) {
      world.fake.add({ summary: movie, offers: [flatrate(NETFLIX)], runtimeMinutes: 90 });
    }
    world.fake.setDiscoverPages(pages);
    const deck = await deckOf(world, "anna", 1);
    // Two TMDB pages (six movies) per deck page: two deck pages reach the target of ten.
    expect(deck.cards).toHaveLength(12);
    expect(deck.nextPage).toBe(3);
  });
});

describe("swiping", () => {
  it("right proposes the movie like the add button does", async () => {
    const world = await setup();
    const result = await likeMovie(db, world.fake.client, world.anna.actor, 3, { now: NOW });
    expect(result.created).toBe(true);
    const entries = await db.select().from(watchlistEntries);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ profileId: world.anna.profile.id, movieId: result.movieId });
  });

  it("right on a movie that is no longer eligible is refused", async () => {
    const world = await setup();
    await deckOf(world);
    world.fake.setOffers(3, [flatrate(PRIME)]);
    const code = await codeOf(
      likeMovie(db, world.fake.client, world.anna.actor, 3, {
        now: new Date(NOW.getTime() + 13 * 3_600_000),
      }),
    );
    expect(code).toBe("MOVIE_NOT_AVAILABLE");
    expect(await db.select().from(watchlistEntries)).toHaveLength(0);
  });

  it("left keeps the movie out of the deck, for that member only", async () => {
    const world = await setup();
    const movieId = await movieIdOf(world, "Film 2");
    expect(await dismissMovie(db, world.anna.actor, movieId)).toEqual({ dismissed: true });
    expect(titlesOf(await deckOf(world, "anna"))).toEqual(["Film 1", "Film 3", "Film 4"]);
    expect(titlesOf(await deckOf(world, "marco"))).toContain("Film 2");
  });

  it("dismissing twice leaves one row", async () => {
    const world = await setup();
    const movieId = await movieIdOf(world, "Film 2");
    await dismissMovie(db, world.anna.actor, movieId);
    expect(await dismissMovie(db, world.anna.actor, movieId)).toEqual({ dismissed: false });
    expect(await db.select().from(watchlistDismissals)).toHaveLength(1);
  });

  it("an unknown movie cannot be dismissed", async () => {
    const world = await setup();
    expect(await codeOf(dismissMovie(db, world.anna.actor, crypto.randomUUID()))).toBe("NOT_FOUND");
  });

  it("the dismissed list shows the member's own, and restoring brings them back to the deck", async () => {
    const world = await setup();
    const one = await movieIdOf(world, "Film 1");
    const three = await movieIdOf(world, "Film 3");
    await dismissMovie(db, world.anna.actor, one);
    await dismissMovie(db, world.anna.actor, three);
    await dismissMovie(db, world.marco.actor, one);

    expect((await listDismissed(db, world.anna.actor)).map((m) => m.title)).toEqual([
      "Film 3",
      "Film 1",
    ]);
    expect(await restoreDismissed(db, world.anna.actor, one)).toEqual({ restored: true });
    expect(await restoreDismissed(db, world.anna.actor, one)).toEqual({ restored: false });
    expect(titlesOf(await deckOf(world, "anna"))).toEqual(["Film 1", "Film 2", "Film 4"]);
    // Anna cannot touch Marco's dismissal: she can only name a movie, never a member.
    const rows = await db.select().from(watchlistDismissals);
    expect(rows.filter((r) => r.profileId === world.marco.profile.id)).toHaveLength(1);
  });

  it("removing a member removes their dismissals", async () => {
    const world = await setup();
    await dismissMovie(db, world.anna.actor, await movieIdOf(world, "Film 1"));
    await removeMember(db, world.admin, { membershipId: world.anna.membership.id });
    expect(await db.select().from(watchlistDismissals)).toHaveLength(0);
  });
});

describe("the feature switch", () => {
  it("every operation refuses when the feature is off", async () => {
    const world = await setup({ featureOn: false });
    const actor = world.anna.actor;
    expect(await codeOf(deckOf(world))).toBe("FEATURE_DISABLED");
    expect(await codeOf(likeMovie(db, world.fake.client, actor, 1, { now: NOW }))).toBe(
      "FEATURE_DISABLED",
    );
    expect(await codeOf(dismissMovie(db, actor, crypto.randomUUID()))).toBe("FEATURE_DISABLED");
    expect(await codeOf(restoreDismissed(db, actor, crypto.randomUUID()))).toBe("FEATURE_DISABLED");
    expect(await codeOf(listDismissed(db, actor))).toBe("FEATURE_DISABLED");
  });

  it("a stranger to the group gets nothing", async () => {
    const world = await setup();
    const outsider = await createProfile(db, "Out");
    const code = await codeOf(
      getSwipeDeck(
        db,
        world.fake.client,
        { groupId: world.groupId, profileId: outsider.id },
        { page: 1 },
      ),
    );
    expect(code).toBe("NOT_A_MEMBER");
  });

  it("turning the feature off keeps the dismissals", async () => {
    const world = await setup();
    await dismissMovie(db, world.anna.actor, await movieIdOf(world, "Film 1"));
    await setFeature(db, world.admin, "CATALOG_SWIPE", { enabled: false });
    expect(await db.select().from(watchlistDismissals)).toHaveLength(1);
  });
});

describe("swiping under the group lock", () => {
  it("a dismissal waits for the feature being switched off and then refuses it", async () => {
    const world = await setup();
    const movieId = await movieIdOf(world, "Film 1");
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupFeatures)
          .set({ enabled: false })
          .where(eq(groupFeatures.feature, "CATALOG_SWIPE"));
      },
      () => dismissMovie(db, world.anna.actor, movieId),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("FEATURE_DISABLED");
    expect(await db.select().from(watchlistDismissals)).toHaveLength(0);
  });

  it("a dismissal waits for the member being removed and then refuses it", async () => {
    const world = await setup();
    const movieId = await movieIdOf(world, "Film 1");
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .delete(memberships)
          .where(
            and(
              eq(memberships.groupId, world.groupId),
              eq(memberships.profileId, world.anna.profile.id),
            ),
          );
      },
      () => dismissMovie(db, world.anna.actor, movieId),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("NOT_A_MEMBER");
    expect(await db.select().from(watchlistDismissals)).toHaveLength(0);
  });
});
