import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { rateLimits } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { resetDb } from "./helpers";
import { createTestDb } from "./test-db";

const { db, pool } = createTestDb();

beforeEach(async () => {
  await resetDb(db);
  await db.delete(rateLimits);
});
afterAll(() => pool.end());

const at = (iso: string) => new Date(iso);

describe("consumeRateLimit", () => {
  it("allows up to the limit and then reports how long to wait", async () => {
    const now = at("2026-03-01T10:00:20Z");
    const options = { key: "k", limit: 3, windowSeconds: 60, now };
    for (let i = 0; i < 3; i++) await consumeRateLimit(db, options);

    const error = await consumeRateLimit(db, options).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("RATE_LIMITED");
    expect((error as DomainError).details).toEqual({ retryAfterSeconds: 40 });
  });

  it("counts each key separately", async () => {
    const now = at("2026-03-01T10:00:00Z");
    await consumeRateLimit(db, { key: "a", limit: 1, windowSeconds: 60, now });
    await consumeRateLimit(db, { key: "b", limit: 1, windowSeconds: 60, now });
  });

  it("starts again in the next window", async () => {
    const options = { key: "k", limit: 1, windowSeconds: 60 };
    await consumeRateLimit(db, { ...options, now: at("2026-03-01T10:00:10Z") });
    await expect(
      consumeRateLimit(db, { ...options, now: at("2026-03-01T10:00:50Z") }),
    ).rejects.toBeInstanceOf(DomainError);
    await consumeRateLimit(db, { ...options, now: at("2026-03-01T10:01:00Z") });
  });

  it("counts correctly under simultaneous attempts", async () => {
    const options = { key: "k", limit: 5, windowSeconds: 60, now: at("2026-03-01T10:00:00Z") };
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => consumeRateLimit(db, options)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
  });

  it("purges windows older than two days", async () => {
    await consumeRateLimit(db, {
      key: "old",
      limit: 1,
      windowSeconds: 60,
      now: at("2026-03-01T10:00:00Z"),
    });
    await consumeRateLimit(db, {
      key: "new",
      limit: 1,
      windowSeconds: 60,
      now: at("2026-03-04T10:00:00Z"),
    });
    const keys = (await db.select().from(rateLimits)).map((r) => r.key);
    expect(keys).toEqual(["new"]);
  });
});
