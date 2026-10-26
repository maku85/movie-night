import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { groupProviders, screeningEvents, screenings } from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { cancelScreening, getCurrentScreening } from "@/services/screening-service";
import { drawMovie, redrawMovie } from "@/services/selection-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import {
  addMember,
  addMemberProfile,
  createGroup,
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
const EVENING = new Date("2026-03-05T20:00:00Z");
const MOVIES = [1, 2, 3];

const ticketOf = (ticket: number) => (max: number) => ticket % max;

async function setup(movieIds: readonly number[] = MOVIES) {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const tmdb = createFakeTmdb(
    movieIds.map((id) => ({ summary: summary(id, `Film ${id}`), offers: [flatrate(NETFLIX)] })),
  );
  for (const id of movieIds) {
    await addToWatchlist(db, tmdb.client, id % 2 === 0 ? anna.actor : admin, id, { now: NOW });
  }
  return { groupId, admin, anna, tmdb };
}

type World = Awaited<ReturnType<typeof setup>>;

async function draw(world: World, ticket = 0, scheduledFor: Date | undefined = EVENING) {
  const outcome = await drawMovie(
    db,
    world.tmdb.client,
    world.admin,
    { scheduledFor },
    { now: NOW, randomInt: ticketOf(ticket) },
  );
  if (outcome.outcome !== "SELECTED") throw new Error("expected a selection");
  return outcome.screening;
}

const redraw = (world: World, screeningId: string, ticket = 0) =>
  redrawMovie(db, world.tmdb.client, world.admin, screeningId, {
    now: NOW,
    randomInt: ticketOf(ticket),
  });

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const rowOf = async (id: string) =>
  (await db.select().from(screenings).where(eq(screenings.id, id)))[0];

describe("redrawMovie", () => {
  it("never brings back the movie on screen, whatever the ticket", async () => {
    for (let ticket = 0; ticket < 6; ticket++) {
      await resetDb(db);
      const world = await setup();
      const first = await draw(world, ticket);
      const next = await redraw(world, first.id, ticket);
      expect(next.screening.title, `ticket ${ticket}`).not.toBe(first.title);
      expect(next.screening.id).not.toBe(first.id);
    }
  });

  it("cancels the old screening with its reason, keeps the date and links the new one", async () => {
    const world = await setup();
    const first = await draw(world);
    const next = await redraw(world, first.id);

    const old = await rowOf(first.id);
    expect(old.status).toBe("CANCELLED");
    const [cancelled] = await db
      .select()
      .from(screeningEvents)
      .where(eq(screeningEvents.screeningId, first.id))
      .then((rows) => rows.filter((row) => row.eventType === "CANCELLED"));
    expect((cancelled.payload as { reason: string }).reason).toMatch(/non gradito/i);

    const current = await getCurrentScreening(db, world.admin);
    expect(current?.id).toBe(next.screening.id);
    expect(current?.status).toBe("SELECTED");
    expect(current?.scheduledFor?.toISOString()).toBe(EVENING.toISOString());
    const [selected] = await db
      .select()
      .from(screeningEvents)
      .where(eq(screeningEvents.screeningId, next.screening.id));
    expect((selected.payload as { redrawOf: string }).redrawOf).toBe(first.id);
  });

  it("keeps leaving out every movie turned down before, and changes nothing when none is left", async () => {
    const world = await setup();
    const first = await draw(world);
    const second = await redraw(world, first.id);
    const third = await redraw(world, second.screening.id);
    expect(new Set([first.title, second.screening.title, third.screening.title]).size).toBe(3);

    const before = await db.select().from(screenings);
    expect(await codeOf(redraw(world, third.screening.id))).toBe("NO_OTHER_MOVIE");
    // Rolled back whole: the movie on screen is still it, and nothing was cancelled or created.
    expect(await db.select().from(screenings)).toEqual(before);
    expect((await rowOf(third.screening.id)).status).toBe("SELECTED");
  });

  it("is for admins only", async () => {
    const world = await setup();
    const first = await draw(world);
    const error = await codeOf(
      redrawMovie(db, world.tmdb.client, world.anna.actor, first.id, { now: NOW }),
    );
    expect(error).toBe("FORBIDDEN");
    expect((await rowOf(first.id)).status).toBe("SELECTED");
  });

  it("refuses a screening that is already closed", async () => {
    const world = await setup();
    const first = await draw(world);
    await cancelScreening(db, world.admin, first.id, { reason: "x" }, { now: NOW });
    expect(await codeOf(redraw(world, first.id))).toBe("INVALID_SCREENING_TRANSITION");
  });

  it("does not find a screening of another group", async () => {
    const world = await setup();
    const other = await createGroup(db, "Altro");
    const movie = await db.query.movies.findFirst();
    if (!movie) throw new Error("expected a movie");
    const foreign = await createScreening(db, { groupId: other.id, movieId: movie.id });
    expect(await codeOf(redraw(world, foreign.id))).toBe("NOT_FOUND");
    expect((await rowOf(foreign.id)).status).toBe("SELECTED");
    // Keep the helper imports honest: a profile in the other group makes no difference.
    const stranger = await createProfile(db, "Estranea");
    await addMember(db, other.id, stranger.id);
    expect(await codeOf(redraw(world, foreign.id))).toBe("NOT_FOUND");
  });

  it("waits for the group lock, so it decides on what is there when it gets its turn", async () => {
    const world = await setup();
    const first = await draw(world);
    const outcome = await raceAgainstOpenTransaction(
      db,
      (tx) => lockGroup(tx, world.groupId),
      () => redraw(world, first.id),
    );
    expect(outcome.ok).toBe(true);
    expect((await rowOf(first.id)).status).toBe("CANCELLED");
  });

  it("lets only one of two simultaneous redraws of the same screening through", async () => {
    const world = await setup();
    const first = await draw(world);
    const results = await Promise.allSettled([redraw(world, first.id), redraw(world, first.id, 1)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected");
    expect(failed?.status === "rejected" ? (failed.reason as DomainError).code : "").toBe(
      "INVALID_SCREENING_TRANSITION",
    );
    // Exactly one active screening is left, and it is the new one.
    const active = (await db.select().from(screenings)).filter((s) => s.status === "SELECTED");
    expect(active).toHaveLength(1);
    expect(active[0].id).not.toBe(first.id);
  });
});
