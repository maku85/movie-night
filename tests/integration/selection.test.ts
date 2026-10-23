import { desc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditLogs,
  groupProviders,
  groupSettings,
  screeningEvents,
  screenings,
  selectionRuns,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { removeMember } from "@/services/membership-service";
import { ensureMovieDetails } from "@/services/movie-service";
import { chooseMovie, drawMovie, listSelectionHistory } from "@/services/selection-service";
import { addToWatchlist, removeFromWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, rent, SKY, summary } from "./fake-tmdb";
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

// Sunday 1 March 2026, 10:00 UTC.
const NOW = new Date("2026-03-01T10:00:00Z");
const HOUR = 60 * 60 * 1000;
const LATER = new Date(NOW.getTime() + 13 * HOUR);

const DUNE = 1;
const ARRIVAL = 2;
const RENT_ONLY = 3;
const SKY_ONLY = 4;
const UNPROPOSED = 5;

function tmdbWithMovies() {
  return createFakeTmdb([
    { summary: summary(DUNE, "Dune"), offers: [flatrate(NETFLIX)] },
    { summary: summary(ARRIVAL, "Arrival"), offers: [flatrate(NETFLIX)] },
    { summary: summary(RENT_ONLY, "Rent Only"), offers: [rent(NETFLIX)] },
    { summary: summary(SKY_ONLY, "Sky Only"), offers: [flatrate(SKY)] },
    { summary: summary(UNPROPOSED, "Nobody Proposed"), offers: [flatrate(NETFLIX)] },
  ]);
}

async function setup(method: "WEIGHTED" | "UNIFORM" | "ADMIN_CHOICE" = "WEIGHTED") {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  await db
    .update(groupSettings)
    .set({ selectionMethod: method })
    .where(eq(groupSettings.groupId, groupId));
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  return { groupId, admin, anna, marco, tmdb: tmdbWithMovies() };
}

type World = Awaited<ReturnType<typeof setup>>;

/** Dune: three proposers. Arrival: one. */
async function seedProposals(world: World) {
  const { admin, anna, marco, tmdb } = world;
  for (const actor of [admin, anna.actor, marco.actor]) {
    await addToWatchlist(db, tmdb.client, actor, DUNE, { now: NOW });
  }
  await addToWatchlist(db, tmdb.client, anna.actor, ARRIVAL, { now: NOW });
}

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return error as DomainError;
}

const titleOf = (outcome: Awaited<ReturnType<typeof drawMovie>>) =>
  outcome.outcome === "SELECTED" ? outcome.screening.title : outcome.outcome;

/** A random source that always lands on `ticket`, folded into the range a real one would use. */
const ticketOf = (ticket: number) => (max: number) => ticket % max;

/**
 * Plays every possible ticket against the same pool and counts how often each movie wins. One
 * database throughout: the order of the movies in the pool depends on their ids, which differ
 * from one database to the next.
 */
async function tally(method: "WEIGHTED" | "UNIFORM", tickets: number) {
  const world = await setup(method);
  await seedProposals(world);
  const wins: Record<string, number> = {};
  for (let ticket = 0; ticket < tickets; ticket++) {
    const outcome = await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      {},
      { now: NOW, randomInt: ticketOf(ticket) },
    );
    wins[titleOf(outcome)] = (wins[titleOf(outcome)] ?? 0) + 1;
    await db.delete(screenings);
  }
  return wins;
}

describe("drawMovie: who wins", () => {
  it("weighted: each movie wins with a probability equal to its number of proposers", async () => {
    // Weights 3 and 1: of the four possible tickets, Dune owns three and Arrival one.
    expect(await tally("WEIGHTED", 4)).toEqual({ Dune: 3, Arrival: 1 });
  });

  it("uniform: every movie has the same chance, whatever the proposers", async () => {
    expect(await tally("UNIFORM", 2)).toEqual({ Dune: 1, Arrival: 1 });
  });

  it("asks the random source once, for an integer below the total weight", async () => {
    for (const [method, total] of [
      ["WEIGHTED", 4],
      ["UNIFORM", 2],
    ] as const) {
      await resetDb(db);
      const world = await setup(method);
      await seedProposals(world);
      const randomInt = vi.fn(() => 0);
      await drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW, randomInt });
      expect(randomInt).toHaveBeenCalledTimes(1);
      expect(randomInt).toHaveBeenCalledWith(total);
    }
  });

  it("counts a member who proposed twice once", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    const randomInt = vi.fn(() => 0);
    await drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW, randomInt });
    expect(randomInt).toHaveBeenCalledWith(1);
  });

  it("ignores the proposals of a member who was removed", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, ARRIVAL, { now: NOW });
    await removeMember(db, world.admin, { membershipId: world.marco.membership.id });

    const randomInt = vi.fn(() => 0);
    const outcome = await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      {},
      { now: NOW, randomInt },
    );
    expect(titleOf(outcome)).toBe("Dune");
    expect(randomInt).toHaveBeenCalledWith(1);
  });
});

describe("drawMovie: the reel", () => {
  const reelOf = (outcome: Awaited<ReturnType<typeof drawMovie>>) =>
    outcome.outcome === "SELECTED" ? outcome.reel : undefined;

  it("hands back the posters of the candidates in a fixed order", async () => {
    const world = await setup("UNIFORM");
    await seedProposals(world);
    const outcome = await drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW });
    expect(reelOf(outcome)).toEqual([
      { tmdbId: DUNE, posterPath: `/${DUNE}.jpg` },
      { tmdbId: ARRIVAL, posterPath: `/${ARRIVAL}.jpg` },
    ]);
  });

  it("leaves out a proposal that is no longer available", async () => {
    const world = await setup("UNIFORM");
    await seedProposals(world);
    world.tmdb.setOffers(DUNE, []);
    const outcome = await drawMovie(db, world.tmdb.client, world.admin, {}, { now: LATER });
    expect(reelOf(outcome)).toEqual([{ tmdbId: ARRIVAL, posterPath: `/${ARRIVAL}.jpg` }]);
  });
});

describe("drawMovie: who can win", () => {
  it("never picks a movie the group already watched", async () => {
    const world = await setup();
    await seedProposals(world);
    const dune = await ensureMovieDetails(db, world.tmdb.client, DUNE, { now: NOW });
    await createScreening(db, {
      groupId: world.groupId,
      movieId: dune.id,
      status: "WATCHED",
      watchedAt: NOW,
    });

    for (const ticket of [0, 1, 2]) {
      const outcome = await drawMovie(
        db,
        world.tmdb.client,
        world.admin,
        {},
        { now: NOW, randomInt: ticketOf(ticket) },
      );
      expect(titleOf(outcome)).toBe("Arrival");
      await db.delete(screenings).where(eq(screenings.status, "SELECTED"));
    }
  });

  it("never picks a movie that is no longer on the group's services", async () => {
    const world = await setup();
    await seedProposals(world);
    world.tmdb.setOffers(DUNE, []);

    for (const ticket of [0, 1, 2]) {
      const outcome = await drawMovie(
        db,
        world.tmdb.client,
        world.admin,
        {},
        { now: LATER, randomInt: ticketOf(ticket) },
      );
      expect(titleOf(outcome)).toBe("Arrival");
      await db.delete(screenings).where(eq(screenings.status, "SELECTED"));
    }
  });

  it("never picks a rental when the group only counts subscriptions", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, ARRIVAL, { now: NOW });
    world.tmdb.setOffers(ARRIVAL, [rent(NETFLIX)]);
    const outcome = await drawMovie(db, world.tmdb.client, world.admin, {}, { now: LATER });
    expect(outcome.outcome).toBe("SKIPPED");
  });

  it("never picks a movie nobody proposed", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, ARRIVAL, { now: NOW });
    for (let ticket = 0; ticket < 3; ticket++) {
      const outcome = await drawMovie(
        db,
        world.tmdb.client,
        world.admin,
        {},
        { now: NOW, randomInt: () => 0 },
      );
      expect(titleOf(outcome)).toBe("Arrival");
      await db.delete(screenings).where(eq(screenings.status, "SELECTED"));
    }
  });

  it("draws among the movies it could verify when others could not be checked", async () => {
    const world = await setup();
    await seedProposals(world);
    world.tmdb.failWatchProvidersFor(DUNE);
    const outcome = await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      {},
      { now: LATER, randomInt: () => 0 },
    );
    expect(titleOf(outcome)).toBe("Arrival");
  });
});

describe("drawMovie: nothing to draw", () => {
  it("records a skipped run and creates no screening when nothing is proposed", async () => {
    const world = await setup();
    const outcome = await drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW });

    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_ELIGIBLE_CANDIDATES" });
    expect(await db.select().from(screenings)).toHaveLength(0);
    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({
      status: "SKIPPED",
      reason: "NO_ELIGIBLE_CANDIDATES",
      screeningId: null,
      triggeredBy: world.admin.profileId,
    });
    expect(run.finishedAt).not.toBeNull();
  });

  it("skips when every proposal is out", async () => {
    const world = await setup();
    await seedProposals(world);
    world.tmdb.setOffers(DUNE, []);
    world.tmdb.setOffers(ARRIVAL, [flatrate(SKY)]);
    const outcome = await drawMovie(db, world.tmdb.client, world.admin, {}, { now: LATER });
    expect(outcome.outcome).toBe("SKIPPED");
    expect(await db.select().from(screenings)).toHaveLength(0);
  });

  it("does not pretend the pool is empty when availability could not be verified", async () => {
    const world = await setup();
    await seedProposals(world);
    world.tmdb.failWatchProviders();

    const error = await codeOf(drawMovie(db, world.tmdb.client, world.admin, {}, { now: LATER }));
    expect(error.code).toBe("CATALOG_UNAVAILABLE");
    expect(await db.select().from(screenings)).toHaveLength(0);
    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({ status: "FAILED", reason: "AVAILABILITY_UNVERIFIED" });
  });
});

describe("drawMovie: the record it leaves", () => {
  it("creates the screening, the run, the event with the proposers' snapshot and an audit entry", async () => {
    const world = await setup();
    await seedProposals(world);
    const outcome = await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      {},
      { now: NOW, randomInt: () => 0 },
    );
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");

    const [screening] = await db.select().from(screenings);
    expect(screening).toMatchObject({
      id: outcome.screening.id,
      status: "SELECTED",
      selectionMethod: "WEIGHTED",
      selectionSource: "MANUAL",
      selectedBy: world.admin.profileId,
    });
    expect(screening.selectedAt.toISOString()).toBe(NOW.toISOString());

    const [run] = await db.select().from(selectionRuns);
    expect(run).toMatchObject({
      status: "COMPLETED",
      screeningId: screening.id,
      id: outcome.runId,
    });

    const [event] = await db.select().from(screeningEvents);
    expect(event).toMatchObject({
      screeningId: screening.id,
      eventType: "SELECTED",
      previousStatus: null,
      newStatus: "SELECTED",
      actorProfileId: world.admin.profileId,
    });
    const payload = event.payload as {
      method: string;
      weight: number;
      poolSize: number;
      totalWeight: number;
      proposers: { displayName: string }[];
    };
    expect(payload).toMatchObject({ method: "WEIGHTED", poolSize: 2, totalWeight: 4 });
    expect(payload.proposers.length).toBe(payload.weight);

    const audit = await db.select().from(auditLogs).where(eq(auditLogs.action, "selection.drawn"));
    expect(audit).toHaveLength(1);
  });

  it("freezes who proposed the movie: later changes do not rewrite history", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW });
    const outcome = await drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW });
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");

    await removeFromWatchlist(db, world.anna.actor, outcome.screening.movieId);
    await removeMember(db, world.admin, { membershipId: world.marco.membership.id });

    const [event] = await db.select().from(screeningEvents);
    const proposers = (event.payload as { proposers: { displayName: string }[] }).proposers;
    expect(proposers.map((p) => p.displayName)).toEqual(["Anna", "Marco"]);
  });

  it("refreshes stale availability from TMDB before choosing", async () => {
    const world = await setup();
    await seedProposals(world);
    const callsBefore = world.tmdb.calls.watchProviders.length;
    await drawMovie(db, world.tmdb.client, world.admin, {}, { now: LATER });
    expect(world.tmdb.calls.watchProviders.length).toBe(callsBefore + 2);
  });

  it("lists every attempt, newest first, for the admins", async () => {
    const world = await setup();
    await drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW });
    await seedProposals(world);
    await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      {},
      { now: new Date(NOW.getTime() + HOUR), randomInt: () => 0 },
    );

    const history = await listSelectionHistory(db, world.admin);
    expect(history.map((h) => h.status)).toEqual(["COMPLETED", "SKIPPED"]);
    expect(history[0].screening).toMatchObject({ status: "SELECTED", selectionSource: "MANUAL" });
    expect(history[0].triggeredByName).toBe("Admin");
    expect(history[1].screening).toBeNull();
    expect((await codeOf(listSelectionHistory(db, world.anna.actor))).code).toBe("FORBIDDEN");
  });
});

describe("drawMovie: refusals", () => {
  it("is reserved to administrators", async () => {
    const world = await setup();
    await seedProposals(world);
    expect(
      (await codeOf(drawMovie(db, world.tmdb.client, world.anna.actor, {}, { now: NOW }))).code,
    ).toBe("FORBIDDEN");
    const stranger = await createProfile(db, "Stranger");
    const outsider = { groupId: world.groupId, profileId: stranger.id };
    expect((await codeOf(drawMovie(db, world.tmdb.client, outsider, {}, { now: NOW }))).code).toBe(
      "NOT_A_MEMBER",
    );
    expect(await db.select().from(screenings)).toHaveLength(0);
    expect(await db.select().from(selectionRuns)).toHaveLength(0);
  });

  it("does not draw when the group picks by hand", async () => {
    const world = await setup("ADMIN_CHOICE");
    await seedProposals(world);
    expect(
      (await codeOf(drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW }))).code,
    ).toBe("DRAW_NOT_ALLOWED");
    expect(await db.select().from(screenings)).toHaveLength(0);
  });

  it("answers with the current screening when there already is one", async () => {
    for (const status of ["SELECTED", "POSTPONED"] as const) {
      await resetDb(db);
      const world = await setup();
      await seedProposals(world);
      const arrival = await ensureMovieDetails(db, world.tmdb.client, ARRIVAL, { now: NOW });
      const current = await createScreening(db, {
        groupId: world.groupId,
        movieId: arrival.id,
        status,
      });
      const callsBefore = world.tmdb.calls.watchProviders.length;

      const error = await codeOf(drawMovie(db, world.tmdb.client, world.admin, {}, { now: LATER }));
      expect(error.code).toBe("SCREENING_ACTIVE");
      expect(error.details).toMatchObject({
        screening: { id: current.id, title: "Arrival", status },
      });
      expect(world.tmdb.calls.watchProviders.length).toBe(callsBefore);
      expect(await db.select().from(screenings)).toHaveLength(1);
    }
  });

  it("rejects a date that makes no sense", async () => {
    const world = await setup();
    await seedProposals(world);
    for (const scheduledFor of [
      new Date(NOW.getTime() - 24 * HOUR),
      new Date(NOW.getTime() + 500 * 24 * HOUR),
      new Date("not a date"),
    ]) {
      expect(
        (
          await codeOf(
            drawMovie(db, world.tmdb.client, world.admin, { scheduledFor }, { now: NOW }),
          )
        ).code,
      ).toBe("VALIDATION_ERROR");
    }
    expect(await db.select().from(screenings)).toHaveLength(0);
  });
});

describe("drawMovie: when it is scheduled", () => {
  async function drawWithSlot(slot: { day: number; time: string } | null, now: Date) {
    const world = await setup();
    await seedProposals(world);
    if (slot) {
      await db
        .update(groupSettings)
        .set({ screeningDayOfWeek: slot.day, screeningTime: slot.time })
        .where(eq(groupSettings.groupId, world.groupId));
    }
    const outcome = await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      {},
      { now, randomInt: () => 0 },
    );
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
    return outcome.screening.scheduledFor;
  }

  it("proposes the next occurrence of the group's usual slot, in Rome time", async () => {
    const winter = await drawWithSlot({ day: 4, time: "21:00" }, NOW);
    expect(winter?.toISOString()).toBe("2026-03-05T20:00:00.000Z");
  });

  it("keeps 21:00 on the wall clock after the clocks change", async () => {
    await resetDb(db);
    const summer = await drawWithSlot({ day: 4, time: "21:00" }, new Date("2026-03-27T10:00:00Z"));
    expect(summer?.toISOString()).toBe("2026-04-02T19:00:00.000Z");
  });

  it("leaves the date empty when the group has no usual slot", async () => {
    expect(await drawWithSlot(null, NOW)).toBeNull();
  });

  it("prefers the date the admin gives", async () => {
    const world = await setup();
    await seedProposals(world);
    await db
      .update(groupSettings)
      .set({ screeningDayOfWeek: 4, screeningTime: "21:00" })
      .where(eq(groupSettings.groupId, world.groupId));
    const scheduledFor = new Date("2026-03-14T19:30:00Z");
    const outcome = await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      { scheduledFor },
      { now: NOW },
    );
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
    expect(outcome.screening.scheduledFor?.toISOString()).toBe(scheduledFor.toISOString());
  });
});

describe("drawMovie: concurrency", () => {
  it("lets exactly one of many simultaneous draws select a movie", async () => {
    const world = await setup();
    await seedProposals(world);
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW }),
      ),
    );

    const selected = results.filter((r) => r.status === "fulfilled");
    expect(selected).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect((result.reason as DomainError).code).toBe("SCREENING_ACTIVE");
      }
    }
    const rows = await db.select().from(screenings);
    expect(rows).toHaveLength(1);
    expect(
      await db.select().from(selectionRuns).where(eq(selectionRuns.status, "COMPLETED")),
    ).toHaveLength(1);
  });

  it("decides on the state at the moment of the draw, not on a stale reading", async () => {
    const world = await setup();
    await seedProposals(world);
    const dune = await ensureMovieDetails(db, world.tmdb.client, DUNE, { now: NOW });
    const arrival = await ensureMovieDetails(db, world.tmdb.client, ARRIVAL, { now: NOW });
    // Whichever movie comes first in the pool owns ticket 0.
    const firstId = [dune.id, arrival.id].sort()[0];
    const firstTitle = firstId === dune.id ? "Dune" : "Arrival";
    const otherTitle = firstTitle === "Dune" ? "Arrival" : "Dune";

    // Another request is marking the first movie as watched and has not committed yet.
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        const { sql } = await import("drizzle-orm");
        await tx.execute(sql`SELECT id FROM groups WHERE id = ${world.groupId} FOR UPDATE`);
        await createScreening(tx, {
          groupId: world.groupId,
          movieId: firstId,
          status: "WATCHED",
          watchedAt: NOW,
        });
      },
      () => drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW, randomInt: () => 0 }),
    );

    expect(outcome.ok).toBe(true);
    const selected =
      outcome.ok && outcome.value.outcome === "SELECTED" ? outcome.value.screening.title : null;
    expect(selected, `ticket 0 would have been ${firstTitle}`).toBe(otherTitle);
  });
});

describe("drawMovie: the last line of defence", () => {
  it("waits for a screening that is being inserted, even by a writer that skips the group lock", async () => {
    const world = await setup();
    await seedProposals(world);
    const arrival = await ensureMovieDetails(db, world.tmdb.client, ARRIVAL, { now: NOW });

    // A writer that ignores the group lock. Its insert still locks the group row (foreign key),
    // which is the very row the draw locks: so the draw waits, then sees the screening.
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await createScreening(tx, {
          groupId: world.groupId,
          movieId: arrival.id,
          status: "SELECTED",
        });
      },
      () => drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW, randomInt: ticketOf(0) }),
    );

    expect(outcome.ok).toBe(false);
    const error = outcome.ok ? null : (outcome.error as DomainError);
    expect(error?.code).toBe("SCREENING_ACTIVE");
    expect(error?.details).toMatchObject({ screening: { title: "Arrival", status: "SELECTED" } });
    expect(await db.select().from(screenings)).toHaveLength(1);
    expect(await db.select().from(selectionRuns)).toHaveLength(0);
  });

  it("does not count a member who is being removed at that very moment", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, ARRIVAL, { now: NOW });
    const randomInt = vi.fn(ticketOf(0));

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await removeMember(tx, world.admin, { membershipId: world.marco.membership.id });
      },
      () => drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW, randomInt }),
    );

    expect(outcome.ok).toBe(true);
    // Marco is gone: only Dune, proposed by Anna alone, is left to draw.
    expect(randomInt).toHaveBeenCalledWith(1);
    const [event] = await db.select().from(screeningEvents);
    expect(
      (event.payload as { proposers: { displayName: string }[] }).proposers.map(
        (p) => p.displayName,
      ),
    ).toEqual(["Anna"]);
  });
});

describe("chooseMovie", () => {
  it("selects the movie the admin names, even if nobody proposed it", async () => {
    const world = await setup();
    const outcome = await chooseMovie(
      db,
      world.tmdb.client,
      world.admin,
      { tmdbId: UNPROPOSED },
      { now: NOW },
    );
    if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");

    expect(outcome.screening).toMatchObject({
      title: "Nobody Proposed",
      selectionMethod: "ADMIN_CHOICE",
      selectionSource: "ADMIN",
    });
    const [event] = await db.select().from(screeningEvents);
    expect(event.payload).toMatchObject({ method: "ADMIN_CHOICE", source: "ADMIN", proposers: [] });
    expect(
      await db.select().from(auditLogs).where(eq(auditLogs.action, "selection.chosen")),
    ).toHaveLength(1);
    const [run] = await db.select().from(selectionRuns);
    expect(run.status).toBe("COMPLETED");
  });

  it("records who had proposed it", async () => {
    const world = await setup();
    await seedProposals(world);
    await chooseMovie(db, world.tmdb.client, world.admin, { tmdbId: DUNE }, { now: NOW });
    const [event] = await db.select().from(screeningEvents);
    const proposers = (event.payload as { proposers: { displayName: string }[] }).proposers;
    expect(proposers.map((p) => p.displayName)).toEqual(["Admin", "Anna", "Marco"]);
  });

  it("works whatever the group's method", async () => {
    for (const method of ["WEIGHTED", "UNIFORM", "ADMIN_CHOICE"] as const) {
      await resetDb(db);
      const world = await setup(method);
      const outcome = await chooseMovie(
        db,
        world.tmdb.client,
        world.admin,
        { tmdbId: DUNE },
        { now: NOW },
      );
      expect(outcome.outcome, method).toBe("SELECTED");
    }
  });

  it("checks eligibility: services, rentals, watched, current selection, unverifiable", async () => {
    const world = await setup();
    const choose = (tmdbId: number, now = NOW) =>
      chooseMovie(db, world.tmdb.client, world.admin, { tmdbId }, { now });

    expect((await codeOf(choose(SKY_ONLY))).code).toBe("MOVIE_NOT_AVAILABLE");
    expect((await codeOf(choose(RENT_ONLY))).code).toBe("MOVIE_NOT_AVAILABLE");

    const arrival = await ensureMovieDetails(db, world.tmdb.client, ARRIVAL, { now: NOW });
    await createScreening(db, {
      groupId: world.groupId,
      movieId: arrival.id,
      status: "WATCHED",
      watchedAt: NOW,
    });
    expect((await codeOf(choose(ARRIVAL))).code).toBe("MOVIE_ALREADY_WATCHED");

    world.tmdb.failWatchProviders();
    expect((await codeOf(choose(DUNE, LATER))).code).toBe("CATALOG_UNAVAILABLE");

    expect(await db.select().from(screenings)).toHaveLength(1);
  });

  it("uses the availability of the moment, not an old one", async () => {
    const world = await setup();
    await chooseMovie(db, world.tmdb.client, world.admin, { tmdbId: DUNE }, { now: NOW });
    await db.delete(screenings);
    world.tmdb.setOffers(DUNE, []);
    expect(
      (
        await codeOf(
          chooseMovie(db, world.tmdb.client, world.admin, { tmdbId: DUNE }, { now: LATER }),
        )
      ).code,
    ).toBe("MOVIE_NOT_AVAILABLE");
  });

  it("answers with the current screening when there already is one", async () => {
    const world = await setup();
    await chooseMovie(db, world.tmdb.client, world.admin, { tmdbId: DUNE }, { now: NOW });
    const error = await codeOf(
      chooseMovie(db, world.tmdb.client, world.admin, { tmdbId: ARRIVAL }, { now: NOW }),
    );
    expect(error.code).toBe("SCREENING_ACTIVE");
    expect(error.details).toMatchObject({ screening: { title: "Dune" } });
    expect(
      (await codeOf(drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW }))).code,
    ).toBe("SCREENING_ACTIVE");
  });

  it("is reserved to administrators", async () => {
    const world = await setup();
    expect(
      (
        await codeOf(
          chooseMovie(db, world.tmdb.client, world.anna.actor, { tmdbId: DUNE }, { now: NOW }),
        )
      ).code,
    ).toBe("FORBIDDEN");
    expect(await db.select().from(screenings)).toHaveLength(0);
  });

  it("lets only one of several simultaneous choices through", async () => {
    const world = await setup();
    const results = await Promise.allSettled(
      [DUNE, ARRIVAL, DUNE, ARRIVAL].map((tmdbId) =>
        chooseMovie(db, world.tmdb.client, world.admin, { tmdbId }, { now: NOW }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.select().from(screenings).orderBy(desc(screenings.createdAt))).toHaveLength(1);
  });

  it("reports a movie TMDB does not know", async () => {
    const world = await setup();
    await expect(
      chooseMovie(db, world.tmdb.client, world.admin, { tmdbId: 999999 }, { now: NOW }),
    ).rejects.toMatchObject({ kind: "not_found" });
  });
});
