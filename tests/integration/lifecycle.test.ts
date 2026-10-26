import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  auditLogs,
  groupProviders,
  screeningEvents,
  screenings,
  selectionRuns,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { removeMember } from "@/services/membership-service";
import {
  cancelScreening,
  getCurrentScreening,
  listScreeningHistory,
  markScreeningWatched,
  postponeScreening,
} from "@/services/screening-service";
import { chooseMovie, drawMovie } from "@/services/selection-service";
import { addToWatchlist, getSharedPool } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import {
  addMemberProfile,
  createProfile,
  raceAgainstOpenTransaction,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const FIRST = new Date("2026-03-05T20:00:00Z");
const SECOND = new Date("2026-03-12T20:00:00Z");
const THIRD = new Date("2026-03-19T20:00:00Z");

const DUNE = 1;
const ARRIVAL = 2;
const FILLER = [11, 12, 13, 14, 15];

const ticketOf = (ticket: number) => (max: number) => ticket % max;

async function setup() {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  const tmdb = createFakeTmdb([
    { summary: summary(DUNE, "Dune"), offers: [flatrate(NETFLIX)] },
    { summary: summary(ARRIVAL, "Arrival"), offers: [flatrate(NETFLIX)] },
    ...FILLER.map((id) => ({ summary: summary(id, `Filler ${id}`), offers: [flatrate(NETFLIX)] })),
  ]);
  return { groupId, admin, anna, marco, tmdb };
}

type World = Awaited<ReturnType<typeof setup>>;

/** Selects a movie the way an admin would, with a planned date. */
async function select(world: World, tmdbId = DUNE, scheduledFor: Date | null = FIRST) {
  const outcome = await chooseMovie(
    db,
    world.tmdb.client,
    world.admin,
    { tmdbId, scheduledFor: scheduledFor ?? undefined },
    { now: NOW },
  );
  if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
  return outcome.screening;
}

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return error as DomainError;
}

const events = (screeningId: string) =>
  db
    .select()
    .from(screeningEvents)
    .where(eq(screeningEvents.screeningId, screeningId))
    .orderBy(asc(screeningEvents.createdAt));
const rowOf = async (screeningId: string) =>
  (await db.select().from(screenings).where(eq(screenings.id, screeningId)))[0];
const auditActions = async () => (await db.select().from(auditLogs)).map((l) => l.action);

describe("postponeScreening", () => {
  it("moves the date, keeps the movie and the original date, and draws nothing", async () => {
    const world = await setup();
    const selected = await select(world);
    const runsBefore = (await db.select().from(selectionRuns)).length;

    const result = await postponeScreening(
      db,
      world.admin,
      selected.id,
      { scheduledFor: SECOND },
      { now: NOW },
    );

    expect(result).toMatchObject({
      id: selected.id,
      movieId: selected.movieId,
      status: "POSTPONED",
    });
    expect(result.scheduledFor?.toISOString()).toBe(SECOND.toISOString());
    expect(result.originalScheduledFor?.toISOString()).toBe(FIRST.toISOString());
    expect(await db.select().from(screenings)).toHaveLength(1);
    expect(await db.select().from(selectionRuns)).toHaveLength(runsBefore);
    expect(
      (await codeOf(drawMovie(db, world.tmdb.client, world.admin, {}, { now: NOW }))).code,
    ).toBe("SCREENING_ACTIVE");
  });

  it("records the old and the new date in the event, and in the audit log", async () => {
    const world = await setup();
    const selected = await select(world);
    await postponeScreening(
      db,
      world.admin,
      selected.id,
      { scheduledFor: SECOND, reason: "  Anna è via  " },
      { now: NOW },
    );

    const [, event] = await events(selected.id);
    expect(event).toMatchObject({
      eventType: "POSTPONED",
      previousStatus: "SELECTED",
      newStatus: "POSTPONED",
    });
    expect(event.payload).toEqual({
      previousScheduledFor: FIRST.toISOString(),
      newScheduledFor: SECOND.toISOString(),
      reason: "Anna è via",
      clearedAttendance: 0,
    });
    expect(await auditActions()).toContain("screening.postponed");
  });

  it("keeps the first planned date through later postponements", async () => {
    const world = await setup();
    const selected = await select(world);
    await postponeScreening(db, world.admin, selected.id, { scheduledFor: SECOND }, { now: NOW });
    const again = await postponeScreening(
      db,
      world.admin,
      selected.id,
      { scheduledFor: THIRD },
      { now: NOW },
    );

    expect(again.status).toBe("POSTPONED");
    expect(again.scheduledFor?.toISOString()).toBe(THIRD.toISOString());
    expect(again.originalScheduledFor?.toISOString()).toBe(FIRST.toISOString());
    expect(await events(selected.id)).toHaveLength(3);
  });

  it("copes with a screening that had no date", async () => {
    const world = await setup();
    const selected = await select(world, DUNE, null);
    expect(selected.scheduledFor).toBeNull();

    const result = await postponeScreening(
      db,
      world.admin,
      selected.id,
      { scheduledFor: SECOND },
      { now: NOW },
    );
    expect(result.originalScheduledFor).toBeNull();
    expect(result.scheduledFor?.toISOString()).toBe(SECOND.toISOString());
    const [, event] = await events(selected.id);
    expect((event.payload as { previousScheduledFor: unknown }).previousScheduledFor).toBeNull();
  });

  it("keeps the original date empty after repeated postponements", async () => {
    const world = await setup();
    const selected = await select(world, DUNE, null);
    await postponeScreening(db, world.admin, selected.id, { scheduledFor: SECOND }, { now: NOW });

    const again = await postponeScreening(
      db,
      world.admin,
      selected.id,
      { scheduledFor: THIRD },
      { now: NOW },
    );

    expect(again.scheduledFor?.toISOString()).toBe(THIRD.toISOString());
    expect(again.originalScheduledFor).toBeNull();
    expect(await events(selected.id)).toHaveLength(3);
  });

  it("refuses dates that make no sense and changes nothing", async () => {
    const world = await setup();
    const selected = await select(world);
    for (const scheduledFor of [
      FIRST,
      new Date(NOW.getTime() - DAY),
      new Date(NOW.getTime() + 500 * DAY),
      new Date("nope"),
    ]) {
      expect(
        (
          await codeOf(
            postponeScreening(db, world.admin, selected.id, { scheduledFor }, { now: NOW }),
          )
        ).code,
      ).toBe("VALIDATION_ERROR");
    }
    const row = await rowOf(selected.id);
    expect(row.status).toBe("SELECTED");
    expect(row.scheduledFor?.toISOString()).toBe(FIRST.toISOString());
    expect(await events(selected.id)).toHaveLength(1);
  });
});

describe("markScreeningWatched", () => {
  it("turns the screening into history, with the date it was watched", async () => {
    const world = await setup();
    const selected = await select(world);
    const result = await markScreeningWatched(db, world.admin, selected.id, {}, { now: FIRST });

    expect(result.status).toBe("WATCHED");
    expect(result.watchedAt?.toISOString()).toBe(FIRST.toISOString());
    const [, event] = await events(selected.id);
    expect(event).toMatchObject({
      eventType: "WATCHED",
      previousStatus: "SELECTED",
      newStatus: "WATCHED",
    });
    expect(await auditActions()).toContain("screening.watched");
  });

  it("works on a postponed screening too, and accepts a past date", async () => {
    const world = await setup();
    const selected = await select(world);
    await postponeScreening(db, world.admin, selected.id, { scheduledFor: SECOND }, { now: NOW });
    const watchedAt = new Date("2026-03-12T22:30:00Z");
    const result = await markScreeningWatched(
      db,
      world.admin,
      selected.id,
      { watchedAt },
      { now: new Date("2026-03-13T09:00:00Z") },
    );
    expect(result.watchedAt?.toISOString()).toBe(watchedAt.toISOString());
  });

  it("records the planned evening when marked the day after, and now when it is still ahead", async () => {
    const world = await setup();
    const late = await select(world, DUNE, FIRST);
    const dayAfter = new Date(FIRST.getTime() + DAY);
    const afterwards = await markScreeningWatched(db, world.admin, late.id, {}, { now: dayAfter });
    expect(afterwards.watchedAt?.toISOString()).toBe(FIRST.toISOString());

    const early = await select(world, ARRIVAL, SECOND);
    const before = await markScreeningWatched(db, world.admin, early.id, {}, { now: NOW });
    expect(before.watchedAt?.toISOString()).toBe(NOW.toISOString());
  });

  it("an explicit date wins over the planned one, and a screening with no date uses now", async () => {
    const world = await setup();
    const planned = await select(world, DUNE, FIRST);
    const watchedAt = new Date("2026-03-05T22:00:00Z");
    const later = new Date(FIRST.getTime() + 2 * DAY);
    const explicit = await markScreeningWatched(
      db,
      world.admin,
      planned.id,
      { watchedAt },
      { now: later },
    );
    expect(explicit.watchedAt?.toISOString()).toBe(watchedAt.toISOString());

    const undated = await select(world, ARRIVAL, null);
    const result = await markScreeningWatched(db, world.admin, undated.id, {}, { now: later });
    expect(result.watchedAt?.toISOString()).toBe(later.toISOString());
  });

  it("refuses a date in the future or a year ago", async () => {
    const world = await setup();
    const selected = await select(world);
    for (const watchedAt of [new Date(NOW.getTime() + DAY), new Date(NOW.getTime() - 401 * DAY)]) {
      expect(
        (
          await codeOf(
            markScreeningWatched(db, world.admin, selected.id, { watchedAt }, { now: NOW }),
          )
        ).code,
      ).toBe("VALIDATION_ERROR");
    }
    expect((await rowOf(selected.id)).status).toBe("SELECTED");
  });

  it("excludes the movie for good: not proposable, not drawable, not choosable", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, ARRIVAL, { now: NOW });
    const selected = await select(world, DUNE);
    await markScreeningWatched(db, world.admin, selected.id, {}, { now: NOW });

    expect(
      (await codeOf(addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW })))
        .code,
    ).toBe("MOVIE_ALREADY_WATCHED");
    expect(
      (
        await codeOf(
          chooseMovie(db, world.tmdb.client, world.admin, { tmdbId: DUNE }, { now: NOW }),
        )
      ).code,
    ).toBe("MOVIE_ALREADY_WATCHED");
    const pool = await getSharedPool(db, world.tmdb.client, world.admin, { now: NOW });
    expect(pool.candidates.map((c) => c.movie.title)).toEqual(["Arrival"]);
    for (const ticket of [0, 1, 2]) {
      const outcome = await drawMovie(
        db,
        world.tmdb.client,
        world.admin,
        {},
        { now: NOW, randomInt: ticketOf(ticket) },
      );
      expect(outcome.outcome === "SELECTED" && outcome.screening.title).toBe("Arrival");
      await db.delete(screenings).where(eq(screenings.status, "SELECTED"));
    }
  });

  it("frees the slot for the next selection", async () => {
    const world = await setup();
    const selected = await select(world, DUNE);
    await markScreeningWatched(db, world.admin, selected.id, {}, { now: NOW });
    const next = await select(world, ARRIVAL);
    expect(next.title).toBe("Arrival");
  });
});

describe("cancelScreening", () => {
  it("closes the screening and keeps the reason in the event and the audit log", async () => {
    const world = await setup();
    const selected = await select(world);
    const result = await cancelScreening(
      db,
      world.admin,
      selected.id,
      { reason: "  Nessuno ha tempo  " },
      { now: NOW },
    );

    expect(result.status).toBe("CANCELLED");
    expect(result.watchedAt).toBeNull();
    expect(result.scheduledFor?.toISOString()).toBe(FIRST.toISOString());
    const [, event] = await events(selected.id);
    expect(event).toMatchObject({
      eventType: "CANCELLED",
      previousStatus: "SELECTED",
      newStatus: "CANCELLED",
    });
    expect(event.payload).toEqual({ reason: "Nessuno ha tempo" });
    const [audit] = (await db.select().from(auditLogs)).filter(
      (l) => l.action === "screening.cancelled",
    );
    expect(audit.details).toMatchObject({ reason: "Nessuno ha tempo", movieId: selected.movieId });
  });

  it("returns the movie to the pool with its proposals, and can be selected again", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW });
    const selected = await select(world, DUNE);
    expect(
      (await getSharedPool(db, world.tmdb.client, world.admin, { now: NOW })).candidates,
    ).toEqual([]);

    await cancelScreening(db, world.admin, selected.id, { reason: "rinviamo" }, { now: NOW });

    const pool = await getSharedPool(db, world.tmdb.client, world.admin, { now: NOW });
    expect(pool.candidates.map((c) => [c.movie.title, c.weight])).toEqual([["Dune", 2]]);
    expect(
      (await addToWatchlist(db, world.tmdb.client, world.admin, DUNE, { now: NOW })).created,
    ).toBe(true);

    const redrawn = await drawMovie(
      db,
      world.tmdb.client,
      world.admin,
      {},
      { now: NOW, randomInt: ticketOf(0) },
    );
    expect(redrawn.outcome === "SELECTED" && redrawn.screening.title).toBe("Dune");
  });

  it("does not draw anything by itself", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, ARRIVAL, { now: NOW });
    const selected = await select(world, DUNE);
    const runsBefore = await db.select().from(selectionRuns);

    await cancelScreening(db, world.admin, selected.id, { reason: "rinviamo" }, { now: NOW });

    expect(await db.select().from(screenings)).toHaveLength(1);
    expect(await db.select().from(selectionRuns)).toHaveLength(runsBefore.length);
    expect(await getCurrentScreening(db, world.admin)).toBeNull();
  });

  it("caps the reason at 500 characters", async () => {
    const world = await setup();
    const selected = await select(world);
    expect(
      (
        await codeOf(
          cancelScreening(db, world.admin, selected.id, { reason: "x".repeat(501) }, { now: NOW }),
        )
      ).code,
    ).toBe("VALIDATION_ERROR");
    expect((await rowOf(selected.id)).status).toBe("SELECTED");
  });

  it("works without a reason", async () => {
    const world = await setup();
    const selected = await select(world);
    await cancelScreening(db, world.admin, selected.id, { reason: "   " }, { now: NOW });
    expect((await rowOf(selected.id)).status).toBe("CANCELLED");
  });
});

describe("a closed screening stays closed", () => {
  const actions = {
    postpone: (world: World, id: string) =>
      postponeScreening(db, world.admin, id, { scheduledFor: SECOND }, { now: NOW }),
    watched: (world: World, id: string) =>
      markScreeningWatched(db, world.admin, id, {}, { now: NOW }),
    cancel: (world: World, id: string) =>
      cancelScreening(db, world.admin, id, { reason: "ok" }, { now: NOW }),
  };

  for (const closing of ["watched", "cancel"] as const) {
    it(`after ${closing}, nothing can be done to it`, async () => {
      const world = await setup();
      const selected = await select(world);
      await actions[closing](world, selected.id);
      const before = await rowOf(selected.id);
      const eventCount = (await events(selected.id)).length;

      for (const [name, act] of Object.entries(actions)) {
        const error = await codeOf(act(world, selected.id));
        expect(error.code, name).toBe("INVALID_SCREENING_TRANSITION");
        expect(error.details, name).toMatchObject({ status: before.status });
      }

      const after = await rowOf(selected.id);
      expect(after.status).toBe(before.status);
      expect(after.watchedAt?.getTime()).toBe(before.watchedAt?.getTime());
      expect(after.scheduledFor?.getTime()).toBe(before.scheduledFor?.getTime());
      expect(await events(selected.id)).toHaveLength(eventCount);
    });
  }

  it("does not know a screening that does not exist", async () => {
    const world = await setup();
    for (const act of Object.values(actions)) {
      expect((await codeOf(act(world, crypto.randomUUID()))).code).toBe("NOT_FOUND");
    }
  });
});

describe("who can act", () => {
  it("only administrators, and nothing changes otherwise", async () => {
    const world = await setup();
    const selected = await select(world);
    const stranger = await createProfile(db, "Stranger");
    const outsider = { groupId: world.groupId, profileId: stranger.id };

    for (const [actor, code] of [
      [world.anna.actor, "FORBIDDEN"],
      [outsider, "NOT_A_MEMBER"],
    ] as const) {
      expect(
        (
          await codeOf(
            postponeScreening(db, actor, selected.id, { scheduledFor: SECOND }, { now: NOW }),
          )
        ).code,
      ).toBe(code);
      expect(
        (await codeOf(markScreeningWatched(db, actor, selected.id, {}, { now: NOW }))).code,
      ).toBe(code);
      expect(
        (await codeOf(cancelScreening(db, actor, selected.id, { reason: "x" }, { now: NOW }))).code,
      ).toBe(code);
    }
    expect((await rowOf(selected.id)).status).toBe("SELECTED");
    expect(await events(selected.id)).toHaveLength(1);
  });
});

describe("concurrent changes", () => {
  it("lets only one of several simultaneous closings through", async () => {
    const world = await setup();
    const selected = await select(world);
    const results = await Promise.allSettled([
      cancelScreening(db, world.admin, selected.id, { reason: "a" }, { now: NOW }),
      markScreeningWatched(db, world.admin, selected.id, {}, { now: NOW }),
      cancelScreening(db, world.admin, selected.id, { reason: "b" }, { now: NOW }),
      markScreeningWatched(db, world.admin, selected.id, {}, { now: NOW }),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) {
      if (r.status === "rejected")
        expect((r.reason as DomainError).code).toBe("INVALID_SCREENING_TRANSITION");
    }
    const row = await rowOf(selected.id);
    expect(["WATCHED", "CANCELLED"]).toContain(row.status);
    expect(row.watchedAt !== null).toBe(row.status === "WATCHED");
    const closing = (await events(selected.id)).filter((e) => e.eventType !== "SELECTED");
    expect(closing).toHaveLength(1);
  });

  it("does not let a screening be watched after it was cancelled at the same moment", async () => {
    const world = await setup();
    const selected = await select(world);

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await cancelScreening(tx, world.admin, selected.id, { reason: "ok" }, { now: NOW });
      },
      () => markScreeningWatched(db, world.admin, selected.id, {}, { now: NOW }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe(
      "INVALID_SCREENING_TRANSITION",
    );
    const row = await rowOf(selected.id);
    expect(row.status).toBe("CANCELLED");
    expect(row.watchedAt).toBeNull();
  });

  it("keeps the first date when two postponements arrive together", async () => {
    const world = await setup();
    const selected = await select(world);
    await Promise.all([
      postponeScreening(db, world.admin, selected.id, { scheduledFor: SECOND }, { now: NOW }),
      postponeScreening(db, world.admin, selected.id, { scheduledFor: THIRD }, { now: NOW }),
    ]);
    const row = await rowOf(selected.id);
    expect(row.originalScheduledFor?.toISOString()).toBe(FIRST.toISOString());
    expect([SECOND.toISOString(), THIRD.toISOString()]).toContain(row.scheduledFor?.toISOString());
    expect(await events(selected.id)).toHaveLength(3);
  });
});

describe("the event history of a screening", () => {
  it("is a chain: each event starts from the status the previous one ended in", async () => {
    const world = await setup();
    const selected = await select(world);
    const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
    await postponeScreening(db, world.admin, selected.id, { scheduledFor: SECOND }, { now: at(1) });
    await postponeScreening(db, world.admin, selected.id, { scheduledFor: THIRD }, { now: at(2) });
    await markScreeningWatched(db, world.admin, selected.id, {}, { now: at(3) });

    const chain = (await events(selected.id)).map((e) => [
      e.eventType,
      e.previousStatus,
      e.newStatus,
    ]);
    expect(chain).toEqual([
      ["SELECTED", null, "SELECTED"],
      ["POSTPONED", "SELECTED", "POSTPONED"],
      ["POSTPONED", "POSTPONED", "POSTPONED"],
      ["WATCHED", "POSTPONED", "WATCHED"],
    ]);
  });
});

describe("getCurrentScreening", () => {
  it("is null when nothing is selected", async () => {
    const world = await setup();
    expect(await getCurrentScreening(db, world.anna.actor)).toBeNull();
  });

  it("describes the movie of the week, who proposed it and how it was chosen", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, DUNE, { now: NOW });
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW });
    await select(world, DUNE);

    const current = await getCurrentScreening(db, world.anna.actor);
    expect(current).toMatchObject({
      title: "Dune",
      status: "SELECTED",
      selectionMethod: "ADMIN_CHOICE",
      selectionSource: "ADMIN",
      selectedByName: "Admin",
      movie: { tmdbId: DUNE, title: "Dune" },
    });
    expect(current?.proposers.map((p) => p.displayName)).toEqual(["Anna", "Marco"]);
    expect(current?.scheduledFor?.toISOString()).toBe(FIRST.toISOString());
  });

  it("shows a postponed screening with the date it was first planned for", async () => {
    const world = await setup();
    const selected = await select(world);
    await postponeScreening(db, world.admin, selected.id, { scheduledFor: SECOND }, { now: NOW });
    const current = await getCurrentScreening(db, world.anna.actor);
    expect(current?.status).toBe("POSTPONED");
    expect(current?.originalScheduledFor?.toISOString()).toBe(FIRST.toISOString());
  });

  it("keeps showing who proposed it even after they leave", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.marco.actor, DUNE, { now: NOW });
    await select(world, DUNE);
    await removeMember(db, world.admin, { membershipId: world.marco.membership.id });
    const current = await getCurrentScreening(db, world.anna.actor);
    expect(current?.proposers.map((p) => p.displayName)).toEqual(["Marco"]);
  });

  it("disappears once the screening is watched or cancelled", async () => {
    const world = await setup();
    const first = await select(world, DUNE);
    await cancelScreening(db, world.admin, first.id, { reason: "x" }, { now: NOW });
    expect(await getCurrentScreening(db, world.anna.actor)).toBeNull();
    const second = await select(world, ARRIVAL);
    await markScreeningWatched(db, world.admin, second.id, {}, { now: NOW });
    expect(await getCurrentScreening(db, world.anna.actor)).toBeNull();
  });

  it("is for members only", async () => {
    const world = await setup();
    const stranger = await createProfile(db, "Stranger");
    expect(
      (await codeOf(getCurrentScreening(db, { groupId: world.groupId, profileId: stranger.id })))
        .code,
    ).toBe("NOT_A_MEMBER");
  });
});

describe("listScreeningHistory", () => {
  async function watchAll(world: World, ids: number[]) {
    const watched: string[] = [];
    for (const [index, tmdbId] of ids.entries()) {
      const selected = await select(world, tmdbId);
      // Watched on consecutive days, so the order is unambiguous.
      const watchedAt = new Date(NOW.getTime() + index * DAY);
      await markScreeningWatched(
        db,
        world.admin,
        selected.id,
        { watchedAt },
        { now: new Date(watchedAt.getTime() + 60_000) },
      );
      watched.push(selected.id);
    }
    return watched;
  }

  it("lists only what was watched, newest first, with the proposers of the time", async () => {
    const world = await setup();
    await addToWatchlist(db, world.tmdb.client, world.anna.actor, FILLER[0], { now: NOW });
    const [first, second] = await watchAll(world, [FILLER[0], FILLER[1]]);
    const cancelled = await select(world, FILLER[2]);
    await cancelScreening(db, world.admin, cancelled.id, { reason: "x" }, { now: NOW });
    await select(world, FILLER[3]);
    await removeMember(db, world.admin, { membershipId: world.anna.membership.id });

    const history = await listScreeningHistory(db, world.marco.actor);
    expect(history.total).toBe(2);
    expect(history.items.map((i) => i.screeningId)).toEqual([second, first]);
    expect(history.items[1].proposers.map((p) => p.displayName)).toEqual(["Anna"]);
    expect(history.items[0].movie.title).toBe("Filler 12");
    expect(history.items[0].selectedByName).toBe("Admin");
  });

  it("paginates", async () => {
    const world = await setup();
    await watchAll(world, FILLER);
    const page1 = await listScreeningHistory(db, world.anna.actor, { page: 1, pageSize: 2 });
    const page3 = await listScreeningHistory(db, world.anna.actor, { page: 3, pageSize: 2 });
    const beyond = await listScreeningHistory(db, world.anna.actor, { page: 9, pageSize: 2 });

    expect(page1).toMatchObject({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    expect(page1.items.map((i) => i.movie.title)).toEqual(["Filler 15", "Filler 14"]);
    expect(page3.items.map((i) => i.movie.title)).toEqual(["Filler 11"]);
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(5);
  });

  it("keeps the page size within bounds", async () => {
    const world = await setup();
    expect((await listScreeningHistory(db, world.anna.actor, { pageSize: 5000 })).pageSize).toBe(
      50,
    );
    expect(
      await listScreeningHistory(db, world.anna.actor, { pageSize: 0, page: -3 }),
    ).toMatchObject({
      pageSize: 1,
      page: 1,
    });
  });

  it("is empty before anything was watched and is for members only", async () => {
    const world = await setup();
    expect(await listScreeningHistory(db, world.anna.actor)).toMatchObject({
      items: [],
      total: 0,
      totalPages: 0,
    });
    const stranger = await createProfile(db, "Stranger");
    expect(
      (await codeOf(listScreeningHistory(db, { groupId: world.groupId, profileId: stranger.id })))
        .code,
    ).toBe("NOT_A_MEMBER");
  });
});
