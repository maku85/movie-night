// What crosses group boundaries: recovering an account (MG-10) and leaving a group (MG-13).
import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  auditLogs,
  invitations,
  memberships,
  profiles,
  screeningAttendance,
  watchlistEntries,
} from "@/lib/db/schema";
import { lockGroup, lockProfiles } from "@/lib/db/transaction";
import { DomainError } from "@/lib/errors";
import {
  acceptInvitation,
  createInvitation,
  createRecoveryInvitation,
} from "@/services/invitation-service";
import { leaveGroup } from "@/services/membership-service";
import {
  addMember,
  createGroup,
  createMovie,
  createProfile,
  createScreening,
  raceAgainstOpenTransaction,
  resetDb,
} from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => pool.end());

async function codeOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return (error as DomainError).code;
}

const actorIn = (groupId: string, profileId: string) => ({ groupId, profileId });

/** Groups A and B. `boss` administers both, `adminA` only A, `adminB` only B. */
async function setup() {
  const a = await createGroup(db, "Alpha");
  const b = await createGroup(db, "Beta");
  const boss = await createProfile(db, "Boss");
  const adminA = await createProfile(db, "Admin A");
  const adminB = await createProfile(db, "Admin B");
  await addMember(db, a.id, boss.id, "ADMIN");
  await addMember(db, b.id, boss.id, "ADMIN");
  await addMember(db, a.id, adminA.id, "ADMIN");
  await addMember(db, b.id, adminB.id, "ADMIN");
  return { a, b, boss, adminA, adminB };
}

describe("recovering an account that is in several groups (MG-10)", () => {
  it("is for an admin of every group of that person", async () => {
    const w = await setup();
    const alone = await createProfile(db, "Only in A");
    const alsoInB = await createProfile(db, "In A and B");
    const aloneIn = await addMember(db, w.a.id, alone.id);
    const sharedInA = await addMember(db, w.a.id, alsoInB.id);
    await addMember(db, w.b.id, alsoInB.id);

    await expect(
      createRecoveryInvitation(db, actorIn(w.a.id, w.adminA.id), { membershipId: aloneIn.id }),
    ).resolves.toBeDefined();

    expect(
      await codeOf(
        createRecoveryInvitation(db, actorIn(w.a.id, w.adminA.id), {
          membershipId: sharedInA.id,
        }),
      ),
    ).toBe("RECOVERY_NOT_ALLOWED");
    // The admin of both can.
    await expect(
      createRecoveryInvitation(db, actorIn(w.a.id, w.boss.id), { membershipId: sharedInA.id }),
    ).resolves.toBeDefined();
  });

  it("refuses an admin of the other group only, who sees the person nowhere else", async () => {
    const w = await setup();
    const member = await createProfile(db, "Member");
    const inA = await addMember(db, w.a.id, member.id);
    await addMember(db, w.b.id, member.id);
    // adminB cannot even name a membership of group A.
    expect(
      await codeOf(
        createRecoveryInvitation(db, actorIn(w.b.id, w.adminB.id), { membershipId: inA.id }),
      ),
    ).toBe("NOT_FOUND");
  });

  it("recovers a person who is in two groups when the same admin runs both", async () => {
    const w = await setup();
    const lost = await createProfile(db, "Lost");
    const lostInA = await addMember(db, w.a.id, lost.id);
    await addMember(db, w.b.id, lost.id);
    const newAccount = await createProfile(db, "New");
    const [before] = await db.select().from(profiles).where(eq(profiles.id, newAccount.id));
    const link = await createRecoveryInvitation(db, actorIn(w.a.id, w.boss.id), {
      membershipId: lostInA.id,
    });

    await acceptInvitation(db, { token: link.token, profileId: newAccount.id });

    const [recovered] = await db.select().from(profiles).where(eq(profiles.id, lost.id));
    expect(recovered.authUserId).toBe(before.authUserId);
    expect(
      await db.select().from(memberships).where(eq(memberships.profileId, lost.id)),
    ).toHaveLength(2);
  });

  it("is checked again when the link is used: the person joined another group meanwhile", async () => {
    const w = await setup();
    const lost = await createProfile(db, "Lost");
    const lostInA = await addMember(db, w.a.id, lost.id);
    const newAccount = await createProfile(db, "New");
    const link = await createRecoveryInvitation(db, actorIn(w.a.id, w.adminA.id), {
      membershipId: lostInA.id,
    });
    // Now in B too, where adminA is nobody.
    await addMember(db, w.b.id, lost.id);

    expect(
      await codeOf(acceptInvitation(db, { token: link.token, profileId: newAccount.id })),
    ).toBe("RECOVERY_NOT_ALLOWED");
    const [lostProfile] = await db.select().from(profiles).where(eq(profiles.id, lost.id));
    const [account] = await db.select().from(profiles).where(eq(profiles.id, newAccount.id));
    expect(lostProfile.authUserId).not.toBe(account.authUserId);
    expect(account.authUserId.startsWith("retired:")).toBe(false);
    const [invitation] = await db.select().from(invitations);
    expect(invitation.consumedAt).toBeNull();
  });

  it("is refused if whoever made the link no longer administers the group", async () => {
    const w = await setup();
    const lost = await createProfile(db, "Lost");
    const lostInA = await addMember(db, w.a.id, lost.id);
    const link = await createRecoveryInvitation(db, actorIn(w.a.id, w.adminA.id), {
      membershipId: lostInA.id,
    });
    await db
      .update(memberships)
      .set({ role: "MEMBER" })
      .where(and(eq(memberships.groupId, w.a.id), eq(memberships.profileId, w.adminA.id)));

    const newAccount = await createProfile(db, "New");
    expect(
      await codeOf(acceptInvitation(db, { token: link.token, profileId: newAccount.id })),
    ).toBe("RECOVERY_NOT_ALLOWED");
  });

  it("is refused for an account that is already in a group: its profile would be retired with it", async () => {
    const w = await setup();
    const lost = await createProfile(db, "Lost");
    const lostInA = await addMember(db, w.a.id, lost.id);
    const link = await createRecoveryInvitation(db, actorIn(w.a.id, w.adminA.id), {
      membershipId: lostInA.id,
    });
    const busy = await createProfile(db, "Busy");
    await addMember(db, w.b.id, busy.id);
    const [before] = await db.select().from(profiles).where(eq(profiles.id, busy.id));

    expect(await codeOf(acceptInvitation(db, { token: link.token, profileId: busy.id }))).toBe(
      "RECOVERY_ACCOUNT_IN_USE",
    );
    const [after] = await db.select().from(profiles).where(eq(profiles.id, busy.id));
    expect(after.authUserId).toBe(before.authUserId);
    expect(
      await db.select().from(memberships).where(eq(memberships.profileId, busy.id)),
    ).toHaveLength(1);
  });

  it("waits for a person who is joining another group at that very moment", async () => {
    const w = await setup();
    const lost = await createProfile(db, "Lost");
    const lostInA = await addMember(db, w.a.id, lost.id);
    const newAccount = await createProfile(db, "New");
    const link = await createRecoveryInvitation(db, actorIn(w.a.id, w.adminA.id), {
      membershipId: lostInA.id,
    });

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        // The first request is in the middle of adding the person to B.
        await lockProfiles(tx, [lost.id]);
        await tx.insert(memberships).values({ groupId: w.b.id, profileId: lost.id });
      },
      () => acceptInvitation(db, { token: link.token, profileId: newAccount.id }),
    );

    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("RECOVERY_NOT_ALLOWED");
  });

  it("joining a group takes the profile's lock too, so a recovery can never miss a join", async () => {
    const w = await setup();
    const joiner = await createProfile(db, "Joiner");
    const invite = await createInvitation(db, actorIn(w.b.id, w.adminB.id), {});

    // A recovery of this very profile is in progress: the join must wait for it.
    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => lockProfiles(tx, [joiner.id]),
      () => acceptInvitation(db, { token: invite.token, profileId: joiner.id }),
    );

    expect(outcome.ok).toBe(true);
  });

  it("two crossed recoveries over the same two groups both finish (no deadlock)", async () => {
    const w = await setup();
    const people = await Promise.all(
      ["One", "Two"].map(async (name) => {
        const profile = await createProfile(db, name);
        const inA = await addMember(db, w.a.id, profile.id);
        await addMember(db, w.b.id, profile.id);
        const account = await createProfile(db, `New ${name}`);
        const link = await createRecoveryInvitation(db, actorIn(w.a.id, w.boss.id), {
          membershipId: inA.id,
        });
        return { link, account };
      }),
    );

    const results = await Promise.allSettled(
      people.map(({ link, account }) =>
        acceptInvitation(db, { token: link.token, profileId: account.id }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
  });
});

describe("leaving a group (MG-13)", () => {
  async function world() {
    const w = await setup();
    const person = await createProfile(db, "Person");
    const inA = await addMember(db, w.a.id, person.id);
    await addMember(db, w.b.id, person.id);
    const movie = await createMovie(db, "Film");
    for (const group of [w.a, w.b]) {
      await db
        .insert(watchlistEntries)
        .values({ groupId: group.id, profileId: person.id, movieId: movie.id });
    }
    return { ...w, person, inA, movie };
  }

  it("removes the membership and the proposals of that group only", async () => {
    const w = await world();
    await leaveGroup(db, actorIn(w.a.id, w.person.id));

    expect(await db.select().from(memberships).where(eq(memberships.id, w.inA.id))).toEqual([]);
    const left = await db
      .select()
      .from(watchlistEntries)
      .where(eq(watchlistEntries.profileId, w.person.id));
    expect(left.map((row) => row.groupId)).toEqual([w.b.id]);
    expect(
      await db.select().from(memberships).where(eq(memberships.profileId, w.person.id)),
    ).toHaveLength(1);
  });

  it("takes the answer for the active screening away, in that group only", async () => {
    const w = await world();
    const screeningA = await createScreening(db, { groupId: w.a.id, movieId: w.movie.id });
    const otherMovie = await createMovie(db, "Other");
    const screeningB = await createScreening(db, { groupId: w.b.id, movieId: otherMovie.id });
    for (const screening of [screeningA, screeningB]) {
      await db
        .insert(screeningAttendance)
        .values({ screeningId: screening.id, profileId: w.person.id, status: "YES" });
    }

    await leaveGroup(db, actorIn(w.a.id, w.person.id));

    const answers = await db.select().from(screeningAttendance);
    expect(answers.map((row) => row.screeningId)).toEqual([screeningB.id]);
  });

  it("leaves a trace in the audit log of that group", async () => {
    const w = await world();
    await leaveGroup(db, actorIn(w.a.id, w.person.id));
    const entries = await db.select().from(auditLogs).where(eq(auditLogs.groupId, w.a.id));
    expect(entries).toMatchObject([
      { action: "member.left", actorProfileId: w.person.id, entityId: w.inA.id },
    ]);
    expect(await db.select().from(auditLogs).where(eq(auditLogs.groupId, w.b.id))).toEqual([]);
  });

  it("is refused to someone who is not a member", async () => {
    const w = await world();
    const stranger = await createProfile(db, "Stranger");
    expect(await codeOf(leaveGroup(db, actorIn(w.a.id, stranger.id)))).toBe("NOT_A_MEMBER");
  });

  it("is refused to the last administrator, and allowed once there is another", async () => {
    const a = await createGroup(db, "Solo");
    const only = await createProfile(db, "Only admin");
    await addMember(db, a.id, only.id, "ADMIN");
    expect(await codeOf(leaveGroup(db, actorIn(a.id, only.id)))).toBe("LAST_ADMIN");

    const second = await createProfile(db, "Second");
    await addMember(db, a.id, second.id, "ADMIN");
    await expect(leaveGroup(db, actorIn(a.id, only.id))).resolves.toBeUndefined();
  });

  it("two administrators leaving together: one stays (the group lock)", async () => {
    const a = await createGroup(db, "Pair");
    const first = await createProfile(db, "First");
    const second = await createProfile(db, "Second");
    await addMember(db, a.id, first.id, "ADMIN");
    const secondIn = await addMember(db, a.id, second.id, "ADMIN");

    const outcome = await raceAgainstOpenTransaction(
      db,
      async (tx) => {
        // The second administrator is leaving at this moment.
        await lockGroup(tx, a.id);
        await tx.delete(memberships).where(eq(memberships.id, secondIn.id));
      },
      () => leaveGroup(db, actorIn(a.id, first.id)),
    );

    expect(outcome.ok ? null : (outcome.error as DomainError).code).toBe("LAST_ADMIN");
    expect(await db.select().from(memberships).where(eq(memberships.groupId, a.id))).toHaveLength(
      1,
    );
  });
});
