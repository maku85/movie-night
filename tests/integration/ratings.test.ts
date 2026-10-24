import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { screeningRatings } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { setAttendance } from "@/services/attendance-service";
import { setFeature } from "@/services/feature-service";
import { removeMember } from "@/services/membership-service";
import { getRatings, getVotePrompt, setRating, VOTE_PROMPT_DAYS } from "@/services/ratings-service";
import { markScreeningWatched } from "@/services/screening-service";
import {
  addMemberProfile,
  createMovie,
  createScreening,
  expectPgError,
  raceAgainstOpenTransaction,
  resetDb,
  setupGroup,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

const NOW = new Date("2026-03-01T10:00:00Z");

/** A watched screening that Anna and Marco attended and Luca did not. */
async function setup({ ratingsOn = true } = {}) {
  const { groupId, admin } = await setupGroup(db);
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const marco = await addMemberProfile(db, groupId, "MEMBER", "Marco");
  const luca = await addMemberProfile(db, groupId, "MEMBER", "Luca");
  await setFeature(db, admin, "ATTENDANCE", { enabled: true });
  if (ratingsOn) {
    await setFeature(db, admin, "RATINGS", { enabled: true });
  }
  const movie = await createMovie(db, "Dune");
  const screening = await createScreening(db, { groupId, movieId: movie.id });
  await setAttendance(db, anna.actor, screening.id, "YES");
  await setAttendance(db, marco.actor, screening.id, "YES");
  await setAttendance(db, luca.actor, screening.id, "MAYBE");
  await markScreeningWatched(db, admin, screening.id, {}, { now: NOW });
  return { groupId, admin, anna, marco, luca, screening };
}

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const votesOf = (screeningId: string) =>
  db.select().from(screeningRatings).where(eq(screeningRatings.screeningId, screeningId));

describe("setRating", () => {
  it("records a vote from someone who was there, and lets them change it", async () => {
    const { anna, screening } = await setup();
    await setRating(db, anna.actor, screening.id, { score: 4, comment: "  Bello  " });
    await setRating(db, anna.actor, screening.id, { score: 5, comment: "" });
    const votes = await votesOf(screening.id);
    expect(votes).toHaveLength(1);
    expect(votes[0]).toMatchObject({ profileId: anna.profile.id, score: 5, comment: null });
  });

  it("is refused to someone who was not there, whatever they answered before", async () => {
    const { groupId, luca, screening, admin } = await setup();
    // "Maybe" became "no" once the film was watched; nobody answered at all for the admin.
    expect(await codeOf(setRating(db, luca.actor, screening.id, { score: 3 }))).toBe(
      "NOT_ATTENDED",
    );
    await setAttendance(db, luca.actor, screening.id, "NO");
    expect(await codeOf(setRating(db, luca.actor, screening.id, { score: 3 }))).toBe(
      "NOT_ATTENDED",
    );
    expect(await codeOf(setRating(db, admin, screening.id, { score: 3 }))).toBe("NOT_ATTENDED");
    const stranger = { groupId, profileId: crypto.randomUUID() };
    expect(await codeOf(setRating(db, stranger, screening.id, { score: 3 }))).toBe("NOT_A_MEMBER");
    expect(await votesOf(screening.id)).toHaveLength(0);
  });

  it("lets someone who was there but had not said so correct their answer first", async () => {
    const { luca, screening } = await setup();
    await setAttendance(db, luca.actor, screening.id, "YES");
    await setRating(db, luca.actor, screening.id, { score: 2 });
    expect(await votesOf(screening.id)).toHaveLength(1);
  });

  it("only rates a watched screening", async () => {
    const { groupId, anna } = await setup();
    const movie = await createMovie(db, "Arrival");
    const upcoming = await createScreening(db, { groupId, movieId: movie.id });
    await setAttendance(db, anna.actor, upcoming.id, "YES");
    expect(await codeOf(setRating(db, anna.actor, upcoming.id, { score: 4 }))).toBe(
      "SCREENING_NOT_WATCHED",
    );
    expect(await codeOf(setRating(db, anna.actor, crypto.randomUUID(), { score: 4 }))).toBe(
      "NOT_FOUND",
    );
  });

  it("is refused while the feature is off", async () => {
    const { anna, screening } = await setup({ ratingsOn: false });
    expect(await codeOf(setRating(db, anna.actor, screening.id, { score: 4 }))).toBe(
      "FEATURE_DISABLED",
    );
    expect(await codeOf(getRatings(db, anna.actor, [screening.id]))).toBe("FEATURE_DISABLED");
  });

  it("rejects a score outside 1 to 5 and a comment over 280 characters", async () => {
    const { anna, screening } = await setup();
    for (const score of [0, 6, 1.5, Number.NaN]) {
      expect(await codeOf(setRating(db, anna.actor, screening.id, { score }))).toBe(
        "VALIDATION_ERROR",
      );
    }
    expect(
      await codeOf(setRating(db, anna.actor, screening.id, { score: 3, comment: "x".repeat(281) })),
    ).toBe("VALIDATION_ERROR");
    await setRating(db, anna.actor, screening.id, { score: 3, comment: "x".repeat(280) });
  });

  it("the database refuses a score or a comment out of range on its own", async () => {
    const { anna, screening } = await setup();
    await expectPgError(
      db
        .insert(screeningRatings)
        .values({ screeningId: screening.id, profileId: anna.profile.id, score: 6 }),
      "23514",
    );
    await expectPgError(
      db
        .insert(screeningRatings)
        .values({ screeningId: screening.id, profileId: anna.profile.id, score: 3, comment: "" }),
      "23514",
    );
  });

  it("a vote waits for a correction of the attendance that is in progress", async () => {
    const { anna, screening } = await setup();
    // Anna has no vote yet, so nothing but the group lock can make her vote wait.
    const result = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await setAttendance(tx, anna.actor, screening.id, "NO");
      },
      () => setRating(db, anna.actor, screening.id, { score: 5 }),
    );
    expect(result.ok).toBe(false);
    expect((result as { error: DomainError }).error.code).toBe("NOT_ATTENDED");
    expect(await votesOf(screening.id)).toHaveLength(0);
  });
});

describe("saying you were not there", () => {
  it("takes back the vote, even if the feature has been switched off", async () => {
    const { admin, anna, marco, screening } = await setup();
    await setRating(db, anna.actor, screening.id, { score: 5 });
    await setRating(db, marco.actor, screening.id, { score: 3 });
    await setFeature(db, admin, "RATINGS", { enabled: false });

    await setAttendance(db, anna.actor, screening.id, "NO");
    const votes = await votesOf(screening.id);
    expect(votes.map((v) => v.profileId)).toEqual([marco.profile.id]);
  });
});

describe("getRatings", () => {
  it("shows the votes by name with the average, the viewer's own and whether they were there", async () => {
    const { anna, marco, luca, screening } = await setup();
    await setRating(db, anna.actor, screening.id, { score: 5, comment: "Capolavoro" });
    await setRating(db, marco.actor, screening.id, { score: 2 });

    const forAnna = (await getRatings(db, anna.actor, [screening.id])).get(screening.id);
    expect(forAnna?.entries.map((e) => [e.displayName, e.score, e.comment])).toEqual([
      ["Anna", 5, "Capolavoro"],
      ["Marco", 2, null],
    ]);
    expect(forAnna?.average).toBe(3.5);
    expect(forAnna?.mine).toEqual({ score: 5, comment: "Capolavoro" });
    expect(forAnna?.viewerAttended).toBe(true);

    const forLuca = (await getRatings(db, luca.actor, [screening.id])).get(screening.id);
    expect(forLuca?.entries).toHaveLength(2);
    expect(forLuca?.mine).toBeNull();
    expect(forLuca?.viewerAttended).toBe(false);
  });

  it("has no average without votes", async () => {
    const { anna, screening } = await setup();
    const result = (await getRatings(db, anna.actor, [screening.id])).get(screening.id);
    expect(result).toMatchObject({ entries: [], average: null, mine: null });
  });
});

describe("removing a member", () => {
  it("keeps their votes, and they can no longer vote", async () => {
    const { admin, anna, screening } = await setup();
    await setRating(db, anna.actor, screening.id, { score: 4 });
    await removeMember(db, admin, { membershipId: anna.membership.id });

    const votes = await votesOf(screening.id);
    expect(votes.map((v) => v.profileId)).toEqual([anna.profile.id]);
    const seen = (await getRatings(db, admin, [screening.id])).get(screening.id);
    expect(seen?.entries.map((e) => e.displayName)).toEqual(["Anna"]);
    expect(await codeOf(setRating(db, anna.actor, screening.id, { score: 1 }))).toBe(
      "NOT_A_MEMBER",
    );
  });
});

describe("getVotePrompt", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const soon = new Date(NOW.getTime() + DAY);

  it("asks someone who was there and has not voted yet", async () => {
    const { anna, screening } = await setup();
    const prompt = await getVotePrompt(db, anna.actor, { now: soon });
    expect(prompt).toEqual({ screeningId: screening.id, title: "Dune" });
  });

  it("stops asking once the member has voted", async () => {
    const { anna, screening } = await setup();
    await setRating(db, anna.actor, screening.id, { score: 4 });
    expect(await getVotePrompt(db, anna.actor, { now: soon })).toBeNull();
  });

  it("does not ask who was not there, or who only answered maybe", async () => {
    const { luca, groupId } = await setup();
    const guest = await addMemberProfile(db, groupId, "MEMBER", "Guest");
    expect(await getVotePrompt(db, luca.actor, { now: soon })).toBeNull();
    expect(await getVotePrompt(db, guest.actor, { now: soon })).toBeNull();
  });

  it("stops asking after a few days", async () => {
    const { anna } = await setup();
    const late = new Date(NOW.getTime() + (VOTE_PROMPT_DAYS + 1) * DAY);
    expect(await getVotePrompt(db, anna.actor, { now: late })).toBeNull();
  });

  it("is off with the votes switched off", async () => {
    const { anna } = await setup({ ratingsOn: false });
    expect(await codeOf(getVotePrompt(db, anna.actor, { now: soon }))).toBe("FEATURE_DISABLED");
  });
});
