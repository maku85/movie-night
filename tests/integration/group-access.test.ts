import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { groups } from "@/lib/db/schema";
import {
  findCurrentSlugOfPrevious,
  listMemberships,
  resolveAccess,
  resolveMembership,
} from "@/services/access-service";
import { assertAdmin, assertMember } from "@/services/authorization";
import { removeMember } from "@/services/membership-service";
import { addMember, createGroup, createProfile, resetDb } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

async function setup() {
  const alpha = await createGroup(db, "Alpha");
  const beta = await createGroup(db, "Beta");
  const anna = await createProfile(db, "Anna");
  const marco = await createProfile(db, "Marco");
  const stranger = await createProfile(db, "Stranger");
  // Anna administers Alpha and is a member of Beta; Marco is the other way round.
  const annaInAlpha = await addMember(db, alpha.id, anna.id, "ADMIN");
  const annaInBeta = await addMember(db, beta.id, anna.id, "MEMBER");
  await addMember(db, alpha.id, marco.id, "MEMBER");
  const marcoInBeta = await addMember(db, beta.id, marco.id, "ADMIN");
  return { alpha, beta, anna, marco, stranger, annaInAlpha, annaInBeta, marcoInBeta };
}

describe("resolveMembership", () => {
  it("gives the role the profile has in that group", async () => {
    const w = await setup();
    expect(await resolveMembership(db, w.anna.id, "alpha")).toMatchObject({
      groupId: w.alpha.id,
      groupName: "Alpha",
      membershipId: w.annaInAlpha.id,
      role: "ADMIN",
    });
    expect(await resolveMembership(db, w.anna.id, "beta")).toMatchObject({
      groupId: w.beta.id,
      role: "MEMBER",
    });
  });

  it("answers the same for a stranger and for a slug that matches nothing", async () => {
    const w = await setup();
    expect(await resolveMembership(db, w.stranger.id, "alpha")).toBeNull();
    expect(await resolveMembership(db, w.stranger.id, "nowhere")).toBeNull();
    expect(await resolveMembership(db, w.anna.id, "nowhere")).toBeNull();
  });

  it("is admin only where the role says so", async () => {
    const w = await setup();
    const inBeta = { groupId: w.beta.id, profileId: w.anna.id };
    const inAlpha = { groupId: w.alpha.id, profileId: w.anna.id };
    await expect(assertAdmin(db, inAlpha)).resolves.toBeUndefined();
    await expect(assertAdmin(db, inBeta)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("a service call fails with NOT_A_MEMBER once the membership is gone", async () => {
    const w = await setup();
    const marcoInBeta = { groupId: w.beta.id, profileId: w.marco.id };
    // The request resolved the membership first, then an admin removed it.
    expect(await resolveMembership(db, w.marco.id, "beta")).not.toBeNull();
    const other = await createProfile(db, "Other");
    await addMember(db, w.beta.id, other.id, "ADMIN");
    await removeMember(
      db,
      { groupId: w.beta.id, profileId: other.id },
      { membershipId: w.marcoInBeta.id },
    );
    expect(await resolveMembership(db, w.marco.id, "beta")).toBeNull();
    await expect(assertMember(db, marcoInBeta)).rejects.toMatchObject({ code: "NOT_A_MEMBER" });
    // Alpha is untouched.
    expect(await resolveMembership(db, w.marco.id, "alpha")).not.toBeNull();
  });
});

describe("listMemberships", () => {
  it("lists every group of the profile, by name, with the role in each", async () => {
    const w = await setup();
    const list = await listMemberships(db, w.anna.id);
    expect(list.map((m) => [m.slug, m.role])).toEqual([
      ["alpha", "ADMIN"],
      ["beta", "MEMBER"],
    ]);
    expect(await listMemberships(db, w.stranger.id)).toEqual([]);
  });
});

describe("resolveAccess with more than one group", () => {
  it("still answers for the first group created", async () => {
    const w = await setup();
    const access = await resolveAccess(db, {
      authUserId: w.anna.authUserId,
      name: "Anna",
      email: "anna@example.com",
      image: null,
    });
    expect(access).toMatchObject({ status: "member", groupId: w.alpha.id, role: "ADMIN" });
  });
});

describe("findCurrentSlugOfPrevious (links shared before addresses were codes)", () => {
  it("leads a member from the old address to the new one, and only a member", async () => {
    const w = await setup();
    await db
      .update(groups)
      .set({ previousSlug: "alpha", slug: "k7m2qx9a" })
      .where(eq(groups.id, w.alpha.id));

    expect(await findCurrentSlugOfPrevious(db, w.anna.id, "alpha")).toBe("k7m2qx9a");
    expect(await findCurrentSlugOfPrevious(db, w.stranger.id, "alpha")).toBeNull();
    expect(await findCurrentSlugOfPrevious(db, w.anna.id, "nothing")).toBeNull();
    // The new address is not an old one.
    expect(await findCurrentSlugOfPrevious(db, w.anna.id, "k7m2qx9a")).toBeNull();
  });
});
