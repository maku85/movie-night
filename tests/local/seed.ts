// Fills the local database with a scenario. Everything goes through the app's own services
// (L-5), so the data respects the same invariants: locks, events, audit, snapshots. Users are
// created through the fake auth server, like the sign-up form does.
// Run: pnpm local:seed [--scenario=full] [--now=2026-10-24T10:00:00Z] [--if-empty]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { usernameToEmail } from "../../src/lib/auth/username";
import { createDb, isLocalDatabaseUrl } from "../../src/lib/db/create-db";
/** Fixed group addresses, mirrored in tests/e2e-session/support.ts. */
export const GROUP_CODE = "cv7k3m2x";
export const SECOND_GROUP_CODE = "cm4t9q8z";

import type { Database } from "../../src/lib/db/types";
import type { Feature } from "../../src/lib/features";
import { createTmdbClient } from "../../src/lib/tmdb/client";
import type { TmdbClient } from "../../src/lib/tmdb/types";
import { ensureProfile, listMemberships } from "../../src/services/access-service";
import { setAttendance } from "../../src/services/attendance-service";
import { bootstrapGroup } from "../../src/services/bootstrap-service";
import { setFeature } from "../../src/services/feature-service";
import { createGroup } from "../../src/services/group-service";
import { acceptInvitation, createInvitation } from "../../src/services/invitation-service";
import { changeMemberRole } from "../../src/services/membership-service";
import { setGroupProviders } from "../../src/services/provider-service";
import { setRating } from "../../src/services/ratings-service";
import {
  cancelScreening,
  markScreeningWatched,
  postponeScreening,
} from "../../src/services/screening-service";
import { chooseMovie, drawMovie } from "../../src/services/selection-service";
import { updateSettings } from "../../src/services/settings-service";
import { announceTheme } from "../../src/services/theme-service";
import { addToWatchlist } from "../../src/services/watchlist-service";

const SCENARIOS = ["empty", "group", "full", "theme", "wheel", "multi"] as const;
type Scenario = (typeof SCENARIOS)[number];

const PASSWORD = "password-locale";
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DATASET = join("tests", "local", "tmdb-dataset");

// Netflix, Prime Video, Disney Plus, Paramount Plus (TMDB ids, region IT).
const GROUP_PROVIDER_IDS = [8, 119, 337, 531];
const PROPOSED_FILMS = 32;
const CHOSEN_FILMS = 4;

const USERS = [
  { username: "anna", name: "Anna" },
  { username: "marco", name: "Marco" },
  { username: "giulia", name: "Giulia" },
  { username: "luca", name: "Luca" },
  { username: "ospite", name: "Ospite" },
] as const;

type Options = { scenario: Scenario; now: Date; ifEmpty: boolean };

function parseArgs(argv: string[]): Options {
  const flag = (name: string) =>
    argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const scenario = (flag("scenario") ?? "full") as Scenario;
  if (!SCENARIOS.includes(scenario)) {
    throw new Error(`Unknown scenario "${scenario}". Use one of: ${SCENARIOS.join(", ")}`);
  }
  // The data is relative to a moment so the "next evening" is always ahead of the day you open
  // the app; pass --now to get the same database on another day.
  const now = new Date(flag("now") ?? `${new Date().toISOString().slice(0, 10)}T10:00:00Z`);
  if (Number.isNaN(now.getTime())) {
    throw new Error("--now must be an ISO date");
  }
  return { scenario, now, ifEmpty: argv.includes("--if-empty") };
}

/** mulberry32: a small seeded generator, so the same seed always draws the same films. */
function seededRandomInt(seed: number) {
  let state = seed;
  return (maxExclusive: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * maxExclusive);
  };
}

async function authCall(path: string, body: object) {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) {
    throw new Error("NEON_AUTH_BASE_URL is not set (run through pnpm local:seed)");
  }
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return {
    ok: response.ok,
    body: (await response.json().catch(() => null)) as { user?: { id?: string } } | null,
  };
}

/** The auth user for a username: signs up, or signs in when the auth service already has it. */
async function ensureAuthUser({ username, name }: (typeof USERS)[number]) {
  const email = usernameToEmail(username);
  let result = await authCall("/sign-up/email", { email, name, password: PASSWORD });
  if (!result.ok) {
    result = await authCall("/sign-in/email", { email, password: PASSWORD });
  }
  if (!result.ok || !result.body?.user?.id) {
    throw new Error(`Could not create or sign in "${username}" on the fake auth server`);
  }
  return { authUserId: result.body.user.id as string, name, email, image: null };
}

type Db = ReturnType<typeof createDb>["db"];

async function wipeDatabase(db: Db) {
  const result = await db.execute(sql`
    SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public'
  `);
  const names = result.rows.map((row) => String(row.name));
  await db.execute(sql.raw(`TRUNCATE ${names.join(", ")} RESTART IDENTITY CASCADE`));
}

// The draws order movies, and the member draw orders people, by id: a random UUID would change
// that order on every run and the same ticket would pick another film. While seeding, these
// tables get ids from a counter instead.
const STABLE_ID_TABLES = ["movies", "profiles"] as const;

async function withStableIds<T>(db: Db, run: () => Promise<T>): Promise<T> {
  for (const [index, table] of STABLE_ID_TABLES.entries()) {
    const sequence = `seed_${table}_ids`;
    const prefix = `00000000-0000-4000-800${index}-`;
    await db.execute(sql.raw(`DROP SEQUENCE IF EXISTS ${sequence}`));
    await db.execute(sql.raw(`CREATE SEQUENCE ${sequence}`));
    await db.execute(
      sql.raw(
        `ALTER TABLE ${table} ALTER COLUMN id SET DEFAULT ('${prefix}' || lpad(nextval('${sequence}')::text, 12, '0'))::uuid`,
      ),
    );
  }
  try {
    return await run();
  } finally {
    for (const table of STABLE_ID_TABLES) {
      await db.execute(
        sql.raw(`ALTER TABLE ${table} ALTER COLUMN id SET DEFAULT gen_random_uuid()`),
      );
      await db.execute(sql.raw(`DROP SEQUENCE seed_${table}_ids`));
    }
  }
}

/**
 * The seed passes its own times to the services, so it can write a history the app never would:
 * a screening postponed before it was drawn, or a check dated after `now`. Fails the run if so.
 */
async function assertConsistent(db: Db, now: Date) {
  const outOfOrder = await db.execute(sql`
    SELECT screening_id, event_type FROM (
      SELECT screening_id, event_type, previous_status,
        lag(new_status) OVER (PARTITION BY screening_id ORDER BY created_at) AS status_before
      FROM screening_events
    ) events
    WHERE previous_status IS DISTINCT FROM status_before
  `);
  const future = await db.execute(sql`
    SELECT 'screening_events' AS name FROM screening_events WHERE created_at > ${now.toISOString()}
    UNION ALL
    SELECT 'movie_availability_checks' FROM movie_availability_checks
    WHERE checked_at > ${now.toISOString()}
  `);
  const problems = [
    ...outOfOrder.rows.map(
      (row) => `${row.event_type} out of order on screening ${row.screening_id}`,
    ),
    ...new Set(future.rows.map((row) => `${row.name} dated after ${now.toISOString()}`)),
  ];
  if (problems.length > 0) {
    throw new Error(`The seed wrote an impossible history:\n  ${problems.join("\n  ")}`);
  }
}

type DatasetFilm = { id: number; releaseDate: string; providerIds: number[] };

/** Films on the group's services, in a stable order, read from the recorded dataset. */
function loadFilms(now: Date): DatasetFilm[] {
  const films: DatasetFilm[] = [];
  for (const file of readdirSync(join(DATASET, "movies")).sort((a, b) => a.localeCompare(b))) {
    const movie = JSON.parse(readFileSync(join(DATASET, "movies", file), "utf8"));
    const offers = JSON.parse(readFileSync(join(DATASET, "watch", file), "utf8")).results.IT;
    const providerIds: number[] = (offers.flatrate ?? []).map(
      (p: { provider_id: number }) => p.provider_id,
    );
    const onGroupServices = providerIds.some((id) => GROUP_PROVIDER_IDS.includes(id));
    const released = movie.release_date && new Date(movie.release_date) <= now;
    if (onGroupServices && released && movie.runtime > 40) {
      films.push({ id: movie.id, releaseDate: movie.release_date, providerIds });
    }
  }
  return films.sort((a, b) => a.id - b.id);
}

/** The most recent Friday at 19:00 UTC that is at least a day before `now`. */
function lastFriday(now: Date): Date {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 19));
  day.setTime(day.getTime() - DAY);
  while (day.getUTCDay() !== 5) {
    day.setTime(day.getTime() - DAY);
  }
  return day;
}

const FEATURES_FOR: Record<"full" | "theme" | "wheel" | "multi", Feature[]> = {
  multi: ["ATTENDANCE", "RATINGS", "STATS", "THEME", "CATALOG_SWIPE", "MEMBER_DRAW", "VARIETY"],
  full: ["ATTENDANCE", "RATINGS", "STATS", "THEME", "CATALOG_SWIPE", "MEMBER_DRAW", "VARIETY"],
  theme: ["ATTENDANCE", "RATINGS", "STATS", "THEME", "CATALOG_SWIPE", "MEMBER_DRAW", "VARIETY"],
  wheel: ["ATTENDANCE", "RATINGS", "STATS", "THEME", "CATALOG_SWIPE", "GENRE_WHEEL", "VARIETY"],
};

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  const tmdbBase = process.env.TMDB_API_BASE_URL;
  if (!url || !isLocalDatabaseUrl(url)) {
    throw new Error("Refusing to seed: DATABASE_URL must point at this machine");
  }
  if (!tmdbBase) {
    throw new Error("TMDB_API_BASE_URL must point at the fake TMDB (run through pnpm local:seed)");
  }

  const { db, pool } = createDb(url);
  try {
    if (options.ifEmpty) {
      const found = await db.execute(sql`SELECT count(*)::int AS n FROM profiles`);
      if (Number(found.rows[0]?.n) > 0) {
        console.log("Database already has data: seed skipped");
        return;
      }
    }
    await wipeDatabase(db);
    await withStableIds(db, () => seed(db, options, tmdbBase));
    await assertConsistent(db, options.now);
    console.log(
      `Seeded scenario "${options.scenario}" (reference time ${options.now.toISOString()})`,
    );
    console.log(`Users: ${USERS.map((u) => u.username).join(", ")} — password: ${PASSWORD}`);
  } finally {
    await pool.end();
  }
}

type Profile = Awaited<ReturnType<typeof ensureProfile>>;

/**
 * Second group for the `multi` scenario: marco is its admin (and a plain member of the first
 * group), anna is a plain member (and admin of the first), ospite belongs to this one only, giulia
 * and luca are not in it. Some films are proposed in both groups on purpose.
 */
async function seedSecondGroup(
  db: Database,
  tmdb: TmdbClient,
  {
    now,
    films,
    randomInt,
  }: { now: Date; films: DatasetFilm[]; randomInt: (max: number) => number },
  { anna, marco, ospite }: { anna: Profile; marco: Profile; ospite: Profile },
) {
  // Like a real group: anna, who administers the first one, creates it; marco joins, takes over
  // as admin, and anna steps down to a plain member.
  const name = "Cineforum del martedì";
  // Fixed addresses keep the end-to-end tests independent of the random codes.
  const created = await createGroup(
    db,
    { profileId: anna.id },
    { name },
    { code: () => SECOND_GROUP_CODE },
  );
  const annaAdmin = { groupId: created.groupId, profileId: anna.id };
  const { token: marcoToken } = await createInvitation(db, annaAdmin, {}, { now });
  const marcoJoined = await acceptInvitation(
    db,
    { token: marcoToken, profileId: marco.id },
    { now },
  );
  await changeMemberRole(db, annaAdmin, { membershipId: marcoJoined.membershipId, role: "ADMIN" });
  const annaIn = (await listMemberships(db, anna.id)).find((m) => m.groupId === created.groupId);
  const admin = { groupId: created.groupId, profileId: marco.id };
  await changeMemberRole(db, admin, { membershipId: annaIn?.membershipId ?? "", role: "MEMBER" });
  const group = { id: created.groupId };

  const members = [marco, anna, ospite].map((profile) => ({
    groupId: group.id,
    profileId: profile.id,
  }));
  const { token: ospiteToken } = await createInvitation(db, admin, {}, { now });
  await acceptInvitation(db, { token: ospiteToken, profileId: ospite.id }, { now });
  await setGroupProviders(
    db,
    admin,
    { providerIds: GROUP_PROVIDER_IDS },
    await tmdb.getAvailableProviders("IT"),
  );
  await updateSettings(db, admin, { screeningDayOfWeek: 2, screeningTime: "21:00" });
  for (const feature of ["ATTENDANCE", "RATINGS", "STATS"] as const) {
    await setFeature(db, admin, feature, { enabled: true });
  }

  // The first three films are also proposed in the first group; the rest only here.
  const shared = films.slice(0, 3);
  const own = films.slice(PROPOSED_FILMS + CHOSEN_FILMS, PROPOSED_FILMS + CHOSEN_FILMS + 9);
  const proposalsAt = new Date(now.getTime() - 30 * DAY);
  for (const [index, film] of [...shared, ...own].entries()) {
    await addToWatchlist(db, tmdb, members[index % 3], film.id, { now: proposalsAt });
  }

  const date = new Date(lastFriday(now).getTime() - 3 * DAY);
  const outcome = await drawMovie(
    db,
    tmdb,
    admin,
    { scheduledFor: date },
    { now: new Date(date.getTime() - 2 * DAY), randomInt },
  );
  if (outcome.outcome !== "SELECTED") {
    throw new Error(`The draw in "${name}" selected nothing: ${JSON.stringify(outcome)}`);
  }
  await markScreeningWatched(
    db,
    admin,
    outcome.screening.id,
    { watchedAt: date },
    { now: new Date(date.getTime() + 3 * HOUR) },
  );
  for (const [index, actor] of members.entries()) {
    await setAttendance(db, actor, outcome.screening.id, "YES");
    await setRating(db, actor, outcome.screening.id, { score: 3 + index, comment: null });
  }
}

async function seed(db: Database, { scenario, now }: Options, tmdbBase: string) {
  const authUsers = [];
  for (const user of USERS) {
    authUsers.push(await ensureAuthUser(user));
  }
  const profiles = [];
  for (const authUser of authUsers) {
    profiles.push(await ensureProfile(db, authUser));
  }
  if (scenario === "empty") {
    return;
  }

  const tmdb = createTmdbClient({ token: "local-fake-token", baseUrl: tmdbBase });
  const [anna, marco, giulia, luca, ospite] = profiles;
  const { groupId } = await bootstrapGroup(
    db,
    {
      authUserId: authUsers[0].authUserId,
      displayName: "Anna",
      groupName: "Cinema del venerdì",
    },
    { code: () => GROUP_CODE },
  );
  const admin = { groupId, profileId: anna.id };
  const memberActors = [anna, marco, giulia, luca].map((profile) => ({
    groupId,
    profileId: profile.id,
  }));

  // Members join the way real people do: with an invitation link.
  for (const member of [marco, giulia, luca]) {
    const { token } = await createInvitation(db, admin, {}, { now });
    await acceptInvitation(db, { token, profileId: member.id }, { now });
  }

  await setGroupProviders(
    db,
    admin,
    { providerIds: GROUP_PROVIDER_IDS },
    await tmdb.getAvailableProviders("IT"),
  );
  await updateSettings(db, admin, { screeningDayOfWeek: 5, screeningTime: "21:00" });

  if (scenario === "group") {
    await createInvitation(db, admin, {}, { now });
    return;
  }

  for (const feature of FEATURES_FOR[scenario]) {
    await setFeature(db, admin, feature, { enabled: true });
  }

  // Films: some proposed, a few kept apart for the admin to choose directly.
  const films = loadFilms(now);
  if (films.length < PROPOSED_FILMS + CHOSEN_FILMS) {
    throw new Error(`The dataset has only ${films.length} usable films`);
  }
  const proposed = films.slice(0, PROPOSED_FILMS);
  const chosen = films.slice(PROPOSED_FILMS, PROPOSED_FILMS + CHOSEN_FILMS);

  const proposalsAt = new Date(now.getTime() - 40 * DAY);
  for (const [index, film] of proposed.entries()) {
    const proposers = [memberActors[index % 4]];
    if (index % 5 === 0) {
      proposers.push(memberActors[(index + 1) % 4]);
    }
    for (const actor of proposers) {
      await addToWatchlist(db, tmdb, actor, film.id, { now: proposalsAt });
    }
  }

  const randomInt = seededRandomInt(20261024);
  const friday = lastFriday(now);
  const evening = (weeksAgo: number) => new Date(friday.getTime() - weeksAgo * 7 * DAY);

  type Past = {
    date: Date;
    how: "draw" | "choose" | "member-draw" | "wheel";
    fate: "watched" | "cancelled";
  };
  const past: Past[] = [
    { date: evening(4), how: "draw", fate: "watched" },
    { date: evening(3), how: "choose", fate: "watched" },
    { date: evening(2), how: "draw", fate: "cancelled" },
    { date: evening(1), how: scenario === "wheel" ? "wheel" : "member-draw", fate: "watched" },
    { date: evening(0), how: "choose", fate: "watched" },
  ];

  let nextChosen = 0;
  const select = async (when: Date, scheduledFor: Date, how: Past["how"]) => {
    const common = { now: when, randomInt };
    const outcome =
      how === "choose"
        ? await chooseMovie(
            db,
            tmdb,
            admin,
            { tmdbId: chosen[nextChosen++].id, scheduledFor },
            { now: when },
          )
        : await drawMovie(
            db,
            tmdb,
            admin,
            {
              scheduledFor,
              memberDraw: how === "member-draw",
              genreWheel: how === "wheel",
            },
            common,
          );
    if (outcome.outcome !== "SELECTED") {
      throw new Error(
        `The ${how} on ${when.toISOString()} selected nothing: ${JSON.stringify(outcome)}`,
      );
    }
    return outcome.screening;
  };

  for (const [week, item] of past.entries()) {
    const screening = await select(new Date(item.date.getTime() - 4 * DAY), item.date, item.how);
    if (item.fate === "cancelled") {
      await cancelScreening(
        db,
        admin,
        screening.id,
        { reason: "Sala non disponibile" },
        { now: item.date },
      );
      continue;
    }
    await markScreeningWatched(
      db,
      admin,
      screening.id,
      { watchedAt: item.date },
      { now: new Date(item.date.getTime() + 3 * HOUR) },
    );
    for (const [index, actor] of memberActors.entries()) {
      // Someone is always missing, a different person each evening.
      const came = (week + index) % 4 !== 3;
      await setAttendance(db, actor, screening.id, came ? "YES" : "NO");
      if (came) {
        const score = 3 + ((week * 2 + index) % 3);
        await setRating(db, actor, screening.id, {
          score,
          comment: score === 5 ? "Serata riuscita!" : null,
        });
      }
    }
  }

  await createInvitation(db, admin, {}, { now });

  if (scenario === "multi") {
    await seedSecondGroup(db, tmdb, { now, films, randomInt }, { anna, marco, ospite });
  }

  if (scenario === "theme") {
    await announceTheme(db, admin, {
      name: "Serata d’azione",
      genres: [{ id: 28, name: "Azione" }],
    });
    return;
  }

  // The next evening is already drawn, then pushed back a week. The draw happens before `now`:
  // run on a Saturday, friday + 1 day would come after the postponement.
  const current = await select(
    new Date(now.getTime() - HOUR),
    new Date(friday.getTime() + 7 * DAY),
    "draw",
  );
  await postponeScreening(
    db,
    admin,
    current.id,
    { scheduledFor: new Date(friday.getTime() + 14 * DAY), reason: "Molti assenti" },
    { now },
  );
  const answers = ["YES", "MAYBE", "NO", "YES"] as const;
  for (const [index, actor] of memberActors.entries()) {
    await setAttendance(db, actor, current.id, answers[index]);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? (error.stack ?? error.message) : error);
  process.exit(1);
});
