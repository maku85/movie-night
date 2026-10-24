import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  groupFeatures,
  groupProviders,
  groupSettings,
  screeningEvents,
  screenings,
} from "@/lib/db/schema";
import { lockGroup } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import { setFeature } from "@/services/feature-service";
import { removeMember } from "@/services/membership-service";
import { cancelScreening, listScreeningHistory } from "@/services/screening-service";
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
async function tally(world: World, tickets: number, input: { memberDraw?: boolean } = {}) {
  const wins: Record<string, number> = {};
  for (let ticket = 0; ticket < tickets; ticket++) {
    const outcome = await draw(world, input, ticket);
    wins[outcome.screening.title] = (wins[outcome.screening.title] ?? 0) + 1;
    await db.delete(screenings).where(eq(screenings.id, outcome.screening.id));
  }
  return wins;
}

async function markWatched(screeningId: string, minutes = 0) {
  await db
    .update(screenings)
    .set({ status: "WATCHED", watchedAt: new Date(NOW.getTime() + minutes * 60_000) })
    .where(eq(screenings.id, screeningId));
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

describe("the member draw", () => {
  it("gives a member with one movie the odds of a member with three", async () => {
    const world = await setup({
      proposals: [
        [ADMIN_FILM, ["admin"]],
        [ANNA_A, ["anna"]],
        [ANNA_B, ["anna"]],
        [ANNA_C, ["anna"]],
      ],
    });
    // Without it every movie has one ticket in four.
    expect(await tally(world, 4)).toEqual({
      "Admin Film": 1,
      "Anna A": 1,
      "Anna B": 1,
      "Anna C": 1,
    });
    // With it, two members of three tickets each.
    expect(await tally(world, 6, { memberDraw: true })).toEqual({
      "Admin Film": 3,
      "Anna A": 1,
      "Anna B": 1,
      "Anna C": 1,
    });
  });

  it("counts a movie proposed by two members for each of them, and ignores the weights", async () => {
    const world = await setup({
      method: "WEIGHTED",
      proposals: [
        [ADMIN_FILM, ["admin", "anna"]],
        [ANNA_A, ["anna"]],
        [MARCO_FILM, ["marco"]],
      ],
    });
    // Admin: shared 1. Anna: shared 1/2, own 1/2. Marco: own 1. Three members, L = 2, six tickets.
    expect(await tally(world, 6, { memberDraw: true })).toEqual({
      "Admin Film": 3,
      "Anna A": 1,
      "Marco Film": 2,
    });
  });

  it("is a plain draw unless it is asked for", async () => {
    const world = await setup({ proposals: ONE_EACH });
    const outcome = await draw(world);
    expect((await selectedPayload(outcome.screening.id)).memberDraw).toBeNull();
    expect(outcome.member).toBeUndefined();
  });

  it("freezes the member in the SELECTED event, answers with them and explains it in the history", async () => {
    const world = await setup({
      proposals: [
        [ADMIN_FILM, ["admin"]],
        [ANNA_A, ["anna"]],
        [ANNA_B, ["anna"]],
      ],
    });
    // Ticket 0 or ticket 3 lands on a different member whatever the id order: find Anna's lone-draw ticket.
    let outcome = await draw(world, { memberDraw: true }, 0);
    if (outcome.member !== "Anna") {
      await db.delete(screenings).where(eq(screenings.id, outcome.screening.id));
      outcome = await draw(world, { memberDraw: true }, 3);
    }
    expect(outcome.member).toBe("Anna");
    expect(["Anna A", "Anna B"]).toContain(outcome.screening.title);

    const payload = await selectedPayload(outcome.screening.id);
    expect(payload).toMatchObject({ weight: 1, totalWeight: 4, poolSize: 3 });
    expect(payload.memberDraw).toMatchObject({
      member: { name: "Anna" },
      movies: 2,
      restarted: false,
    });
    expect(payload.memberDraw.round).toHaveLength(2);
    expect(payload.memberDraw.lap).toEqual([payload.memberDraw.member.id]);

    await markWatched(outcome.screening.id, 1);
    const history = await listScreeningHistory(db, world.admin);
    expect(history.items[0].memberDrawNote).toBe(
      "Estrazione del partecipante: è uscito «Anna» (2 film in lista), tra 2 persone ancora nel giro con la stessa probabilità.",
    );
  });

  it("says so when the member had a single movie", async () => {
    const world = await setup({ proposals: [[ADMIN_FILM, ["admin"]]] });
    const outcome = await draw(world, { memberDraw: true });
    expect(outcome.member).toBe("Admin");
    await markWatched(outcome.screening.id, 1);
    const history = await listScreeningHistory(db, world.admin);
    expect(history.items[0].memberDrawNote).toContain("Aveva un solo film");
  });

  it("is filtered by the theme: only members with a movie that fits can come out", async () => {
    const world = await setup({
      proposals: [
        [ADMIN_FILM, ["admin"]],
        [ANNA_A, ["anna"]],
        [MARCO_FILM, ["marco"]],
      ],
    });
    await setFeature(db, world.admin, "THEME", { enabled: true });
    await announceTheme(db, world.admin, { genres: [{ id: COMEDY, name: "Commedia" }] });
    expect(await tally(world, 3, { memberDraw: true })).toEqual({ "Anna A": 3 });
  });
});

describe("the round", () => {
  it("does not draw anyone twice until everybody has come out, then starts again", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const seen: string[] = [];
    for (let evening = 0; evening < 3; evening++) {
      const outcome = await draw(world, { memberDraw: true }, evening);
      seen.push(outcome.member ?? "");
      await markWatched(outcome.screening.id, evening + 1);
    }
    expect([...seen].sort()).toEqual(["Admin", "Anna", "Marco"]);

    const next = await draw(world, { memberDraw: true });
    expect(seen).toContain(next.member);
    const payload = await selectedPayload(next.screening.id);
    expect(payload.memberDraw.restarted).toBe(true);
    expect(payload.memberDraw.round).toHaveLength(3);
    expect(payload.memberDraw.lap).toEqual([payload.memberDraw.member.id]);
  });

  it("keeps the turn with the draws that came before, whatever the ticket", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const first = await draw(world, { memberDraw: true }, 0);
    await markWatched(first.screening.id, 1);
    // Every ticket of the second draw lands on someone else.
    for (let ticket = 0; ticket < 2; ticket++) {
      const second = await draw(world, { memberDraw: true }, ticket);
      expect(second.member).not.toBe(first.member);
      await db.delete(screenings).where(eq(screenings.id, second.screening.id));
    }
  });

  it("does not use up the turn of a member whose evening was cancelled", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const first = await draw(world, { memberDraw: true }, 0);
    await cancelScreening(
      db,
      world.admin,
      first.screening.id,
      { reason: "Maltempo" },
      { now: NOW },
    );

    const next = await draw(world, { memberDraw: true }, 0);
    const payload = await selectedPayload(next.screening.id);
    expect(payload.memberDraw.round).toHaveLength(3);
    expect(payload.memberDraw.restarted).toBe(false);
    // The same ticket lands on the same member again: nothing was consumed.
    expect(next.member).toBe(first.member);
  });

  it("drops a member who left the group and lets a new one in", async () => {
    const world = await setup({
      proposals: [
        [ADMIN_FILM, ["admin"]],
        [ANNA_A, ["anna"]],
        [MARCO_FILM, ["marco"]],
      ],
    });
    await removeMember(db, world.admin, { membershipId: world.memberships.marco.id });
    const first = await draw(world, { memberDraw: true }, 0);
    await markWatched(first.screening.id, 1);

    const dina = await addMemberProfile(db, world.groupId, "MEMBER", "Dina");
    await addToWatchlist(db, world.fake.client, dina.actor, DINA_FILM, { now: NOW });

    const names = new Set<string>();
    for (let ticket = 0; ticket < 2; ticket++) {
      const second = await draw(world, { memberDraw: true }, ticket);
      names.add(second.member ?? "");
      const payload = await selectedPayload(second.screening.id);
      expect(payload.memberDraw.round.map((m: { name: string }) => m.name)).not.toContain(
        first.member,
      );
      expect(payload.memberDraw.round.map((m: { name: string }) => m.name)).not.toContain("Marco");
      await db.delete(screenings).where(eq(screenings.id, second.screening.id));
    }
    expect(names.has(first.member ?? "")).toBe(false);
    expect(names.has("Dina")).toBe(true);
  });

  it("is not moved by a plain draw in between", async () => {
    const world = await setup({ proposals: TWO_EACH });
    const first = await draw(world, { memberDraw: true }, 0);
    await markWatched(first.screening.id, 1);
    const plain = await draw(world, {}, 0);
    await markWatched(plain.screening.id, 2);
    const second = await draw(world, { memberDraw: true }, 0);
    expect(second.member).not.toBe(first.member);
    const payload = await selectedPayload(second.screening.id);
    expect(payload.memberDraw.round).toHaveLength(2);
  });
});

describe("what the member draw cannot be combined with", () => {
  it("is refused when the feature is off", async () => {
    const world = await setup({ proposals: ONE_EACH, featureOn: false });
    expect(
      await codeOf(
        drawMovie(db, world.fake.client, world.admin, { memberDraw: true }, { now: NOW }),
      ),
    ).toBe("FEATURE_DISABLED");
    expect(await db.select().from(screenings)).toEqual([]);
  });

  it("is refused together with the genre wheel, even with a feature off", async () => {
    const world = await setup({ proposals: ONE_EACH });
    for (const wheelOn of [true, false]) {
      await setFeature(db, world.admin, "GENRE_WHEEL", { enabled: wheelOn });
      expect(
        await codeOf(
          drawMovie(
            db,
            world.fake.client,
            world.admin,
            { memberDraw: true, genreWheel: true },
            { now: NOW },
          ),
        ),
      ).toBe("VALIDATION_ERROR");
    }
    expect(await db.select().from(screenings)).toEqual([]);
  });

  it("is refused together with the anti-repetition, and switches it off when only on by default", async () => {
    const world = await setup({ proposals: ONE_EACH });
    await setFeature(db, world.admin, "VARIETY", { enabled: true });
    expect(
      await codeOf(
        drawMovie(
          db,
          world.fake.client,
          world.admin,
          { memberDraw: true, avoidRepeats: true },
          { now: NOW },
        ),
      ),
    ).toBe("VALIDATION_ERROR");
    expect(await db.select().from(screenings)).toEqual([]);

    const outcome = await draw(world, { memberDraw: true });
    const payload = await selectedPayload(outcome.screening.id);
    expect(payload.variety).toBeNull();
    expect(payload.memberDraw).not.toBeNull();
  });

  it("works with the uniform method too", async () => {
    const world = await setup({ proposals: ONE_EACH, method: "UNIFORM" });
    expect(await tally(world, 3, { memberDraw: true })).toEqual({
      "Admin Film": 1,
      "Anna A": 1,
      "Marco Film": 1,
    });
  });
});

describe("the member draw under the group lock", () => {
  it("a draw waits for the feature being switched off and then refuses it", async () => {
    const world = await setup({ proposals: ONE_EACH });
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await lockGroup(tx, world.groupId);
        await tx
          .update(groupFeatures)
          .set({ enabled: false })
          .where(eq(groupFeatures.feature, "MEMBER_DRAW"));
      },
      () => draw(world, { memberDraw: true }),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("FEATURE_DISABLED");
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
              restarted: false,
              lap: [world.admin.profileId],
            },
          },
          createdAt: new Date(NOW.getTime() - 86_400_000),
        });
      },
      () => draw(world, { memberDraw: true }, 0),
    );
    expect(outcome.ok).toBe(true);
    const selected = outcome.ok ? outcome.value : null;
    expect(selected?.member).not.toBe("Admin");
    const payload = await selectedPayload(selected?.screening.id ?? "");
    expect(payload.memberDraw.round).toHaveLength(2);
    expect(payload.memberDraw.lap).toContain(world.admin.profileId);
  });
});
