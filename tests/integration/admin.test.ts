import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, groupProviders, groupSettings, groups } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { TmdbError } from "@/lib/tmdb/types";
import { listAuditLog } from "@/services/audit-service";
import { renameGroup } from "@/services/group-service";
import {
  acceptInvitation,
  createInvitation,
  revokeInvitation,
} from "@/services/invitation-service";
import { changeMemberRole } from "@/services/membership-service";
import { getAdminOverview } from "@/services/overview-service";
import { chooseMovie, drawMovie } from "@/services/selection-service";
import { getSettings, updateSettings } from "@/services/settings-service";
import { addToWatchlist } from "@/services/watchlist-service";
import { catalog, createFakeTmdb, flatrate, NETFLIX, rent, SKY, summary } from "./fake-tmdb";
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
const DUNE = 1;
const RENT_ONLY = 3;

async function setup() {
  const { groupId, admin } = await setupGroup(db);
  await db
    .insert(groupProviders)
    .values({ groupId, tmdbProviderId: NETFLIX, providerName: "Netflix" });
  const anna = await addMemberProfile(db, groupId, "MEMBER", "Anna");
  const tmdb = createFakeTmdb([
    { summary: summary(DUNE, "Dune"), offers: [flatrate(NETFLIX)] },
    { summary: summary(RENT_ONLY, "Rent Only"), offers: [rent(NETFLIX)] },
  ]);
  return { groupId, admin, anna, tmdb };
}

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const settingsAudits = async () =>
  (await db.select().from(auditLogs)).filter((l) => l.action === "settings.updated");

describe("settings", () => {
  it("starts with the documented defaults", async () => {
    const { admin } = await setup();
    expect(await getSettings(db, admin)).toEqual({
      selectionMethod: "WEIGHTED",
      includeRentals: false,
      screeningDayOfWeek: null,
      screeningTime: null,
      timezone: "Europe/Rome",
      countryCode: "IT",
    });
  });

  it("changes only what it is told to, and records the old and new values", async () => {
    const { groupId, admin } = await setup();
    const result = await updateSettings(db, admin, { includeRentals: true });

    expect(result).toMatchObject({ includeRentals: true, selectionMethod: "WEIGHTED" });
    const [audit] = await settingsAudits();
    expect(audit.details).toEqual({ changes: { includeRentals: { from: false, to: true } } });
    const [row] = await db.select().from(groupSettings).where(eq(groupSettings.groupId, groupId));
    expect(row.updatedBy).toBe(admin.profileId);
  });

  it("keeps the usual day and time together", async () => {
    const { admin } = await setup();
    const set = await updateSettings(db, admin, { screeningDayOfWeek: 4, screeningTime: "21:00" });
    expect(set).toMatchObject({ screeningDayOfWeek: 4, screeningTime: "21:00" });

    // Changing the day alone is fine while a time exists; clearing both is fine; one alone is not.
    expect((await updateSettings(db, admin, { screeningDayOfWeek: 5 })).screeningTime).toBe(
      "21:00",
    );
    expect(
      await updateSettings(db, admin, { screeningDayOfWeek: null, screeningTime: null }),
    ).toMatchObject({
      screeningDayOfWeek: null,
      screeningTime: null,
    });
    expect(await codeOf(updateSettings(db, admin, { screeningDayOfWeek: 3 }))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await codeOf(updateSettings(db, admin, { screeningTime: "20:00" }))).toBe(
      "VALIDATION_ERROR",
    );
    expect(await getSettings(db, admin)).toMatchObject({
      screeningDayOfWeek: null,
      screeningTime: null,
    });
  });

  it("accepts a time with seconds and reads it back as HH:MM", async () => {
    const { admin } = await setup();
    await updateSettings(db, admin, { screeningDayOfWeek: 4, screeningTime: "21:30:00" });
    expect((await getSettings(db, admin)).screeningTime).toBe("21:30");
  });

  it("leaves no trace when nothing actually changes", async () => {
    const { admin } = await setup();
    await updateSettings(db, admin, { selectionMethod: "WEIGHTED", includeRentals: false });
    expect(await settingsAudits()).toHaveLength(0);
  });

  it("changes country and time zone, dropping only the services the new country lacks", async () => {
    const { groupId, admin, tmdb } = await setup();
    await db
      .insert(groupProviders)
      .values({ groupId, tmdbProviderId: SKY, providerName: "Sky Go" });
    const spain = { ...tmdb.client, getAvailableProviders: async () => [catalog[0]] }; // Netflix only

    const result = await updateSettings(
      db,
      admin,
      { countryCode: "ES", timezone: "Europe/Madrid" },
      spain,
    );

    expect(result).toMatchObject({ countryCode: "ES", timezone: "Europe/Madrid" });
    const kept = await db
      .select({ id: groupProviders.tmdbProviderId })
      .from(groupProviders)
      .where(eq(groupProviders.groupId, groupId));
    expect(kept.map((row) => row.id)).toEqual([NETFLIX]);
    const [audit] = await settingsAudits();
    expect(audit.details).toEqual({
      changes: {
        countryCode: { from: "IT", to: "ES" },
        timezone: { from: "Europe/Rome", to: "Europe/Madrid" },
      },
      removedProviders: ["Sky Go"],
    });
  });

  it("keeps the services when only the time zone changes", async () => {
    const { groupId, admin } = await setup();
    await updateSettings(db, admin, { timezone: "America/New_York" });
    const rows = await db.select().from(groupProviders).where(eq(groupProviders.groupId, groupId));
    expect(rows).toHaveLength(1);
  });

  it("refuses a new country when TMDB cannot list its services, and changes nothing", async () => {
    const { groupId, admin, tmdb } = await setup();
    const down = {
      ...tmdb.client,
      getAvailableProviders: async () => {
        throw new TmdbError("unavailable", "down");
      },
    };
    await expect(updateSettings(db, admin, { countryCode: "ES" }, down)).rejects.toBeInstanceOf(
      TmdbError,
    );
    expect((await getSettings(db, admin)).countryCode).toBe("IT");
    const rows = await db.select().from(groupProviders).where(eq(groupProviders.groupId, groupId));
    expect(rows).toHaveLength(1);
  });

  it("is reserved to administrators", async () => {
    const { groupId, admin, anna } = await setup();
    const stranger = await createProfile(db, "Stranger");
    const outsider = { groupId, profileId: stranger.id };
    expect(await codeOf(getSettings(db, anna.actor))).toBe("FORBIDDEN");
    expect(await codeOf(updateSettings(db, anna.actor, { includeRentals: true }))).toBe(
      "FORBIDDEN",
    );
    expect(await codeOf(updateSettings(db, outsider, { includeRentals: true }))).toBe(
      "NOT_A_MEMBER",
    );
    expect((await getSettings(db, admin)).includeRentals).toBe(false);
  });

  describe("and what they change in the rest of the app", () => {
    it("rentals make a rent-only movie proposable", async () => {
      const { admin, anna, tmdb } = await setup();
      expect(
        await codeOf(addToWatchlist(db, tmdb.client, anna.actor, RENT_ONLY, { now: NOW })),
      ).toBe("MOVIE_NOT_AVAILABLE");
      await updateSettings(db, admin, { includeRentals: true });
      expect(
        (await addToWatchlist(db, tmdb.client, anna.actor, RENT_ONLY, { now: NOW })).created,
      ).toBe(true);
      await updateSettings(db, admin, { includeRentals: false });
      expect(
        await codeOf(chooseMovie(db, tmdb.client, admin, { tmdbId: RENT_ONLY }, { now: NOW })),
      ).toBe("MOVIE_NOT_AVAILABLE");
    });

    it("the selection method decides whether the draw is allowed", async () => {
      const { admin, anna, tmdb } = await setup();
      await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });

      await updateSettings(db, admin, { selectionMethod: "ADMIN_CHOICE" });
      expect(await codeOf(drawMovie(db, tmdb.client, admin, {}, { now: NOW }))).toBe(
        "DRAW_NOT_ALLOWED",
      );

      await updateSettings(db, admin, { selectionMethod: "UNIFORM" });
      const outcome = await drawMovie(db, tmdb.client, admin, {}, { now: NOW });
      expect(outcome.outcome === "SELECTED" && outcome.screening.selectionMethod).toBe("UNIFORM");
    });

    it("the usual day and time give the next draw its date, in Rome time", async () => {
      const { admin, anna, tmdb } = await setup();
      await addToWatchlist(db, tmdb.client, anna.actor, DUNE, { now: NOW });
      await updateSettings(db, admin, { screeningDayOfWeek: 4, screeningTime: "21:00" });

      const outcome = await drawMovie(db, tmdb.client, admin, {}, { now: NOW });
      expect(outcome.outcome === "SELECTED" && outcome.screening.scheduledFor?.toISOString()).toBe(
        "2026-03-05T20:00:00.000Z",
      );
    });
  });
});

describe("listAuditLog", () => {
  it("shows what admins did, newest first, with who did it", async () => {
    const { admin } = await setup();
    await updateSettings(db, admin, { includeRentals: true });
    await updateSettings(db, admin, { selectionMethod: "UNIFORM" });

    const page = await listAuditLog(db, admin);
    expect(page.items.slice(0, 2).map((i) => i.action)).toEqual([
      "settings.updated",
      "settings.updated",
    ]);
    expect(page.items[0].actorName).toBe("Admin");
    expect(page.items[0].details).toMatchObject({
      changes: { selectionMethod: { to: "UNIFORM" } },
    });
    expect(page.items.map((i) => i.action)).toContain("group.bootstrapped");
    expect(page.total).toBe(page.items.length);
  });

  it("paginates and keeps the page size within bounds", async () => {
    const { admin } = await setup();
    for (let i = 0; i < 4; i++) {
      await updateSettings(db, admin, { includeRentals: i % 2 === 0 });
    }
    const first = await listAuditLog(db, admin, { page: 1, pageSize: 2 });
    const second = await listAuditLog(db, admin, { page: 2, pageSize: 2 });
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(2);
    expect(new Set([...first.items, ...second.items].map((i) => i.id)).size).toBe(4);
    expect(first.totalPages).toBe(Math.ceil(first.total / 2));
    expect((await listAuditLog(db, admin, { pageSize: 5000 })).pageSize).toBe(100);
  });

  it("never contains an invitation token", async () => {
    const { admin } = await setup();
    const { token } = await createInvitation(db, admin);
    expect(JSON.stringify(await listAuditLog(db, admin))).not.toContain(token);
  });

  it("is reserved to administrators", async () => {
    const { groupId, anna } = await setup();
    const stranger = await createProfile(db, "Stranger");
    expect(await codeOf(listAuditLog(db, anna.actor))).toBe("FORBIDDEN");
    expect(await codeOf(listAuditLog(db, { groupId, profileId: stranger.id }))).toBe(
      "NOT_A_MEMBER",
    );
  });
});

describe("getAdminOverview", () => {
  it("counts members, admins, providers and only the invitations still usable", async () => {
    const { admin } = await setup();
    const open = await createInvitation(db, admin, {}, { now: NOW });
    const revoked = await createInvitation(db, admin, {}, { now: NOW });
    await createInvitation(
      db,
      admin,
      { expiresInDays: 1 },
      { now: new Date(NOW.getTime() - 3 * 24 * 3600 * 1000) },
    );
    const used = await createInvitation(db, admin, {}, { now: NOW });
    await revokeInvitation(db, admin, revoked.id, { now: NOW });
    const newcomer = await createProfile(db, "Newcomer");
    await acceptInvitation(db, { token: used.token, profileId: newcomer.id }, { now: NOW });

    const overview = await getAdminOverview(db, admin, { now: NOW });
    expect(overview).toMatchObject({
      memberCount: 3,
      adminCount: 1,
      pendingInvitations: 1,
      providerCount: 1,
      currentScreening: null,
    });
    expect(open.id).toBeTruthy();
  });

  it("shows the current screening and is reserved to administrators", async () => {
    const { admin, anna, tmdb } = await setup();
    await chooseMovie(db, tmdb.client, admin, { tmdbId: DUNE }, { now: NOW });
    expect((await getAdminOverview(db, admin)).currentScreening?.title).toBe("Dune");
    expect(await codeOf(getAdminOverview(db, anna.actor))).toBe("FORBIDDEN");
  });
});

describe("renameGroup", () => {
  it("changes the name, keeps the slug and records the old and the new name", async () => {
    const { groupId, admin } = await setupGroup(db);
    const [before] = await db.select().from(groups).where(eq(groups.id, groupId));

    expect(await renameGroup(db, admin, { name: "  Cineforum del giovedì " })).toEqual({
      name: "Cineforum del giovedì",
    });

    const [after] = await db.select().from(groups).where(eq(groups.id, groupId));
    expect(after.name).toBe("Cineforum del giovedì");
    expect(after.slug).toBe(before.slug);
    const [audit] = (await db.select().from(auditLogs)).filter((l) => l.action === "group.renamed");
    expect(audit.details).toEqual({ from: "Friends", to: "Cineforum del giovedì" });
    expect(audit.actorProfileId).toBe(admin.profileId);
  });

  it("does nothing, and logs nothing, when the name is the same", async () => {
    const { admin } = await setupGroup(db);
    await renameGroup(db, admin, { name: "Friends" });
    expect((await db.select().from(auditLogs)).filter((l) => l.action === "group.renamed")).toEqual(
      [],
    );
  });

  it("refuses an empty or too long name", async () => {
    const { admin } = await setupGroup(db);
    for (const name of ["", "   ", "x".repeat(121)]) {
      await expect(renameGroup(db, admin, { name })).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
      });
    }
  });

  it("is reserved to administrators", async () => {
    const { groupId } = await setupGroup(db);
    const member = await addMemberProfile(db, groupId);
    await expect(renameGroup(db, member.actor, { name: "Mio" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
    expect(group.name).toBe("Friends");
  });

  it("waits for the group lock and then sees that the administrator was demoted meanwhile", async () => {
    const { groupId, admin } = await setupGroup(db);
    const other = await addMemberProfile(db, groupId, "ADMIN");

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        await changeMemberRole(tx, admin, { membershipId: other.membership.id, role: "MEMBER" });
      },
      () => renameGroup(db, other.actor, { name: "Nuovo" }),
    );

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("FORBIDDEN");
    const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
    expect(group.name).toBe("Friends");
  });
});
