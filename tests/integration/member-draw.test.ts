import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  auditLogs,
  groupFeatures,
  groupProviders,
  groupSettings,
  screeningEvents,
  screenings,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { setFeature } from "@/services/feature-service";
import { clearMember, drawMember, getNextMember } from "@/services/member-draw-service";
import { removeMember } from "@/services/membership-service";
import {
  cancelScreening,
  listScreeningHistory,
  markScreeningWatched,
} from "@/services/screening-service";
import { drawMovie } from "@/services/selection-service";
import { announceTheme } from "@/services/theme-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { createFakeTmdb, flatrate, NETFLIX, summary } from "./fake-tmdb";
import {
  addMemberProfile,
  createMovie,
  createScreening,
  raceAgainstOpenTransaction,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

// Each draw gets a later clock, as in real life: the round is read from the newest event.
let tick = 0;

beforeEach(async () => {
  tick = 0;
  await resetDb(db);
});
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");
const SCIFI = 878;
const COMEDY = 35;

const ADMIN_FILM = 10;
const ANNA_A = 11;
const ANNA_B = 12;
const ANNA_C = 13;
const MARCO_FILM = 14;
const DINA_FILM = 15;
const ADMIN_B = 16;
const MARCO_B = 17;

const CATALOG: [number, string, number[]][] = [
  [ADMIN_FILM, "Admin Film", [SCIFI]],
  [ANNA_A, "Anna A", [COMEDY]],
  [ANNA_B, "Anna B", [COMEDY]],
  [ANNA_C, "Anna C", [COMEDY]],
  [MARCO_FILM, "Marco Film", [SCIFI]],
  [DINA_FILM, "Dina Film", [COMEDY]],
  [ADMIN_B, "Admin B", [SCIFI]],
  [MARCO_B, "Marco B", [SCIFI]],
];

type Who = "admin" | "anna" | "marco";

async function setup({
  proposals,
  method = "WEIGHTED",
  featureOn = true,
}: {
  proposals: [number, Who[]][];
  method?: "WEIGHTED" | "UNIFORM";
  featureOn?: boolean;
}) {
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
  const fake = createFakeTmdb(
    CATALOG.map(([id, title, genreIds]) => ({
      summary: summary(id, title, genreIds),
      offers: [flatrate(NETFLIX)],
      runtimeMinutes: 100,
    })),
  );
  if (featureOn) {
    await setFeature(db, admin, "MEMBER_DRAW", { enabled: true });
  }
  const actors = { admin, anna: anna.actor, marco: marco.actor };
  for (const [id, who] of proposals) {
    for (const name of who) {
      await addToWatchlist(db, fake.client, actors[name], id, { now: NOW });
    }
  }
  return {
    groupId,
    admin,
    fake,
    actors,
    memberships: { anna: anna.membership, marco: marco.membership },
  };
}

type World = Awaited<ReturnType<typeof setup>>;

const ticketOf = (ticket: number) => (max: number) => ticket % max;

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const NAMES = { admin: "Admin", anna: "Anna", marco: "Marco" } as const;

const idOf = (world: World, who: Who) => world.actors[who].profileId;

const excludeIds = (world: World, ...who: Who[]) => who.map((name) => idOf(world, name));

/** Announces `who` by playing tickets until they come out: the id order of the wheel is random. */
async function announceAs(world: World, who: Who, excludedIds: string[] = []) {
  for (let ticket = 0; ticket < 3; ticket++) {
    const result = await drawMember(
      db,
      world.admin,
      { excludedIds },
      { randomInt: ticketOf(ticket) },
    );
    if (result.member.name === NAMES[who]) return result;
  }
  throw new Error(`${who} never came out`);
}

async function draw(world: World, input: Parameters<typeof drawMovie>[3] = {}, ticket = 0) {
  tick += 1;
  const outcome = await drawMovie(db, world.fake.client, world.admin, input, {
    now: new Date(NOW.getTime() + tick * 60_000),
    randomInt: ticketOf(ticket),
  });
  if (outcome.outcome !== "SELECTED") {
    throw new Error(`Expected a movie, got ${outcome.outcome}`);
  }
  return outcome;
}

/** Plays every ticket from 0 to `tickets - 1` and counts the wins by title. */
async function tally(world: World, tickets: number) {
  const wins: Record<string, number> = {};
  for (let ticket = 0; ticket < tickets; ticket++) {
    const outcome = await draw(world, {}, ticket);
    wins[outcome.screening.title] = (wins[outcome.screening.title] ?? 0) + 1;
    await db.delete(screenings).where(eq(screenings.id, outcome.screening.id));
  }
  return wins;
}

async function watch(world: World, screeningId: string) {
  tick += 1;
  await markScreeningWatched(
    db,
    world.admin,
    screeningId,
    {},
    { now: new Date(NOW.getTime() + tick * 60_000) },
  );
}

async function selectedPayload(screeningId: string) {
  const [event] = await db
    .select({ payload: screeningEvents.payload })
    .from(screeningEvents)
    .where(eq(screeningEvents.screeningId, screeningId));
  // biome-ignore lint/suspicious/noExplicitAny: a loose JSON payload read back in assertions
  return event.payload as Record<string, any>;
}

const ONE_EACH: [number, Who[]][] = [
  [ADMIN_FILM, ["admin"]],
  [ANNA_A, ["anna"]],
  [MARCO_FILM, ["marco"]],
];

/** Two movies each, so that a watched evening does not empty a member's list. */
const TWO_EACH: [number, Who[]][] = [
  ...ONE_EACH,
  [ADMIN_B, ["admin"]],
  [ANNA_B, ["anna"]],
  [MARCO_B, ["marco"]],
];

describe("drawing the member of the evening", () => {
  it("announces one member, every member with the same chance, to the whole group", async () => {
    const world = await setup({ proposals: ONE_EACH });
    const winners: string[] = [];
    for (const ticket of [0, 1, 2]) {
      const result = await drawMember(db, world.admin, {}, { randomInt: ticketOf(ticket) });
      expect(result.wheel).toHaveLength(3);
      expect(result.restarted).toBe(false);
      winners.push(result.member.name);
    }
    expect([...winners].sort()).toEqual(["Admin", "Anna", "Marco"]);

    const seenByAnna = await getNextMember(db, world.actors.anna);
    expect(seenByAnna?.member.name).toBe(winners[2]);
  });

  it("does not need the member to have proposed anything yet: that is what the announcement is for", async () => {
    const world = await setup({ proposals: [[ADMIN_FILM, ["admin"]]] });
    const result = await announceAs(world, "anna");
    expect(result.wheel).toHaveLength(3);
  });

  it("leaves out the members the admin takes out by hand, without using up their turn", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const out = excludeIds(world, "admin", "marco");
    for (const ticket of [0, 1, 2]) {
      const result = await drawMember(
        db,
        world.admin,
        { excludedIds: out },
        { randomInt: ticketOf(ticket) },
      );
      expect(result.member.name).toBe("Anna");
      expect(result.wheel.map((m) => m.name)).toEqual(["Anna"]);
      expect(result.excluded.map((m) => m.name).sort()).toEqual(["Admin", "Marco"]);
    }
    const film = await draw(world);
    const payload = await selectedPayload(film.screening.id);
    expect(payload.memberDraw.excluded.sort()).toEqual(["Admin", "Marco"]);
    // Only Anna used a turn: the others are still in the round.
    expect(payload.memberDraw.lap).toEqual([idOf(world, "anna")]);
    await watch(world, film.screening.id);
    const next = await drawMember(db, world.admin, {}, { randomInt: ticketOf(0) });
    expect(next.wheel.map((m) => m.name).sort()).toEqual(["Admin", "Marco"]);
  });

  it("refuses to take everyone out, a stranger's id, a non-admin and a draw with the feature off", async () => {
    const world = await setup({ proposals: ONE_EACH });
    expect(
      await codeOf(
        drawMember(db, world.admin, { excludedIds: excludeIds(world, "admin", "anna", "marco") }),
      ),
    ).toBe("VALIDATION_ERROR");
    expect(await codeOf(drawMember(db, world.admin, { excludedIds: [crypto.randomUUID()] }))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await codeOf(drawMember(db, world.actors.anna, {}))).toBe("FORBIDDEN");
    expect(await codeOf(clearMember(db, world.actors.anna))).toBe("FORBIDDEN");

    await setFeature(db, world.admin, "MEMBER_DRAW", { enabled: false });
    expect(await codeOf(drawMember(db, world.admin, {}))).toBe("FEATURE_DISABLED");
    expect(await getNextMember(db, world.actors.anna)).toBeNull();
  });

  it("replaces the announcement and clears it, with an audit entry each time", async () => {
    const world = await setup({ proposals: ONE_EACH });
    await announceAs(world, "anna");
    await announceAs(world, "marco");
    expect((await getNextMember(db, world.admin))?.member.name).toBe("Marco");
    await clearMember(db, world.admin);
    expect(await getNextMember(db, world.admin)).toBeNull();
    await clearMember(db, world.admin);

    const actions = (await db.select().from(auditLogs))
      .map((row) => row.action)
      .filter((action) => action.startsWith("member_draw."));
    expect(actions.at(-1)).toBe("member_draw.cleared");
    expect(actions.filter((a) => a === "member_draw.announced").length).toBeGreaterThanOrEqual(2);
  });

  it("is refused while an evening is active", async () => {
    const world = await setup({ proposals: ONE_EACH });
    await draw(world);
    expect(await codeOf(drawMember(db, world.admin, {}))).toBe("MEMBER_DRAW_LOCKED");
    expect(await codeOf(clearMember(db, world.admin))).toBe("MEMBER_DRAW_LOCKED");
  });
});

describe("the movie drawn from the announced member's list", () => {
  it("is a plain draw while nobody is announced", async () => {
    const world = await setup({ proposals: ONE_EACH });
    expect(await tally(world, 3)).toEqual({ "Admin Film": 1, "Anna A": 1, "Marco Film": 1 });
  });

  it("picks only among that member's movies, every one with the same chance", async () => {
    const world = await setup({
      proposals: [
        [ADMIN_FILM, ["admin"]],
        [ANNA_A, ["anna"]],
        [ANNA_B, ["anna", "marco"]],
        [ANNA_C, ["anna"]],
        [MARCO_FILM, ["marco"]],
      ],
    });
    await announceAs(world, "anna");
    // Weighted by proposers, Anna B would weigh 2; inside a member's list everything weighs 1.
    expect(await tally(world, 3)).toEqual({ "Anna A": 1, "Anna B": 1, "Anna C": 1 });
  });

  it("works with the uniform method too", async () => {
    const world = await setup({ proposals: TWO_EACH, method: "UNIFORM" });
    await announceAs(world, "marco");
    expect(await tally(world, 2)).toEqual({ "Marco Film": 1, "Marco B": 1 });
  });

  it("is narrowed by the theme as well", async () => {
    const world = await setup({
      proposals: [
        [ANNA_A, ["anna"]],
        [ADMIN_FILM, ["anna"]],
        [MARCO_FILM, ["marco"]],
      ],
    });
    await setFeature(db, world.admin, "THEME", { enabled: true });
    await announceTheme(db, world.admin, { genres: [{ id: SCIFI, name: "Fantascienza" }] });
    await announceAs(world, "anna");
    expect(await tally(world, 2)).toEqual({ "Admin Film": 2 });
  });

  it("freezes the member in the SELECTED event and explains it in the history", async () => {
    const world = await setup({
      proposals: [
        [ADMIN_FILM, ["admin"]],
        [ANNA_A, ["anna"]],
        [ANNA_B, ["anna"]],
      ],
    });
    await announceAs(world, "anna", excludeIds(world, "marco"));
    const outcome = await draw(world);
    expect(["Anna A", "Anna B"]).toContain(outcome.screening.title);

    const payload = await selectedPayload(outcome.screening.id);
    expect(payload).toMatchObject({ weight: 1, totalWeight: 2, poolSize: 2 });
    expect(payload.memberDraw).toMatchObject({
      member: { name: "Anna" },
      movies: 2,
      excluded: ["Marco"],
      restarted: false,
    });
    expect(payload.memberDraw.lap).toEqual([idOf(world, "anna")]);

    await watch(world, outcome.screening.id);
    const history = await listScreeningHistory(db, world.admin);
    expect(history.items[0].memberDrawNote).toBe(
      "Estrazione del partecipante: è uscito «Anna», tra 2 persone ancora nel giro con la stessa probabilità. Il film è stato estratto tra i suoi 2 film. Tolti a mano dall’estrazione: Marco.",
    );
  });

  it("skips, without creating an evening, when the member has proposed nothing yet", async () => {
    const world = await setup({ proposals: [[ADMIN_FILM, ["admin"]]] });
    await announceAs(world, "anna");
    tick += 1;
    const outcome = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    expect(outcome).toMatchObject({
      outcome: "SKIPPED",
      reason: "NO_CANDIDATES_FOR_MEMBER",
      member: "Anna",
    });
    expect(await db.select().from(screenings)).toEqual([]);
  });

  it("skips when the member left the group after being announced", async () => {
    const world = await setup({ proposals: ONE_EACH });
    await announceAs(world, "anna");
    await removeMember(db, world.admin, { membershipId: world.memberships.anna.id });
    const outcome = await drawMovie(db, world.fake.client, world.admin, {}, { now: NOW });
    expect(outcome).toMatchObject({ outcome: "SKIPPED", reason: "NO_CANDIDATES_FOR_MEMBER" });
  });

  it("turns the anti-repetition off, and refuses it when asked for", async () => {
    const world = await setup({ proposals: ONE_EACH });
    await setFeature(db, world.admin, "VARIETY", { enabled: true });
    await announceAs(world, "anna");
    expect(
      await codeOf(
        drawMovie(db, world.fake.client, world.admin, { avoidRepeats: true }, { now: NOW }),
      ),
    ).toBe("VALIDATION_ERROR");
    const outcome = await draw(world);
    expect((await selectedPayload(outcome.screening.id)).variety).toBeNull();
  });
});

describe("the round", () => {
  it("does not draw anyone twice until everybody has come out, then starts again", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const seen: string[] = [];
    for (let evening = 0; evening < 3; evening++) {
      const result = await drawMember(db, world.admin, {}, { randomInt: ticketOf(0) });
      expect(result.wheel).toHaveLength(3 - evening);
      expect(seen).not.toContain(result.member.name);
      seen.push(result.member.name);
      const film = await draw(world);
      await watch(world, film.screening.id);
    }
    expect([...seen].sort()).toEqual(["Admin", "Anna", "Marco"]);

    const again = await drawMember(db, world.admin, {}, { randomInt: ticketOf(0) });
    expect(again.restarted).toBe(true);
    expect(again.wheel).toHaveLength(3);
    const film = await draw(world);
    expect((await selectedPayload(film.screening.id)).memberDraw.lap).toEqual([again.member.id]);
  });

  it("clears the announcement when the evening is watched, but not when it is cancelled", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const announced = await announceAs(world, "anna");
    const first = await draw(world);
    await cancelScreening(
      db,
      world.admin,
      first.screening.id,
      { reason: "Maltempo" },
      { now: NOW },
    );
    expect((await getNextMember(db, world.admin))?.member.id).toBe(announced.member.id);

    // The cancelled evening did not use up Anna's turn: she is still on the wheel.
    const again = await drawMember(db, world.admin, {}, { randomInt: ticketOf(0) });
    expect(again.wheel).toHaveLength(3);
    await announceAs(world, "anna");
    const second = await draw(world);
    await watch(world, second.screening.id);
    expect(await getNextMember(db, world.admin)).toBeNull();
  });

  it("is not moved by a plain draw in between", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const plain = await draw(world);
    expect((await selectedPayload(plain.screening.id)).memberDraw).toBeNull();
    await watch(world, plain.screening.id);
    const result = await drawMember(db, world.admin, {}, { randomInt: ticketOf(0) });
    expect(result.wheel).toHaveLength(3);
  });
});

describe("the member draw under the group lock", () => {
  it("a draw waits for an evening being created and then refuses it", async () => {
    const world = await setup({ proposals: ONE_EACH });
    const movie = await createMovie(db, "Earlier");
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await createScreening(tx, { groupId: world.groupId, movieId: movie.id });
      },
      () => drawMember(db, world.admin, {}),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("MEMBER_DRAW_LOCKED");
    expect(await getNextMember(db, world.admin)).toBeNull();
  });

  it("a draw waits for an evening being recorded and then leaves that member out", async () => {
    const world = await setup({ proposals: ONE_EACH });
    const movie = await createMovie(db, "Earlier");
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        const earlier = await createScreening(tx, {
          groupId: world.groupId,
          movieId: movie.id,
          status: "WATCHED",
          watchedAt: new Date(NOW.getTime() - 86_400_000),
        });
        await tx.insert(screeningEvents).values({
          screeningId: earlier.id,
          eventType: "SELECTED",
          newStatus: "SELECTED",
          payload: {
            memberDraw: {
              member: { id: world.admin.profileId, name: "Admin" },
              movies: 1,
              round: [],
              excluded: [],
              restarted: false,
              lap: [world.admin.profileId],
            },
          },
          createdAt: new Date(NOW.getTime() - 86_400_000),
        });
      },
      () => drawMember(db, world.admin, {}, { randomInt: ticketOf(0) }),
    );
    expect(outcome.ok).toBe(true);
    const result = outcome.ok ? outcome.value : null;
    expect(result?.member.name).not.toBe("Admin");
    expect(result?.wheel).toHaveLength(2);
  });

  it("a movie draw waits for the announcement being changed and then follows it", async () => {
    const world = await setup({ proposals: ONE_EACH });
    await announceAs(world, "anna");
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupFeatures)
          .set({
            config: {
              nextMember: {
                member: { id: world.admin.profileId, name: "Admin" },
                round: [],
                excluded: [],
                restarted: false,
              },
            },
          })
          .where(eq(groupFeatures.feature, "MEMBER_DRAW"));
      },
      () => draw(world),
    );
    expect(outcome.ok && outcome.value.screening.title).toBe("Admin Film");
  });
});
