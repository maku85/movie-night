import { lt, sql } from "drizzle-orm";
import { rateLimits } from "@/lib/db/schema";
import type { Database } from "@/lib/db/types";
import { DomainError } from "@/lib/errors";

const PURGE_AFTER_MS = 2 * 24 * 60 * 60 * 1000;

type RateLimit = { key: string; limit: number; windowSeconds: number; now?: Date };

/**
 * Counts one attempt in a fixed window and throws RATE_LIMITED past the limit. Call it outside
 * the business transaction: a rollback there must not erase the attempt.
 */
export async function consumeRateLimit(db: Database, options: RateLimit): Promise<void> {
  const { key, limit, windowSeconds, now = new Date() } = options;
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);

  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });

  if (row.count === 1) {
    await db
      .delete(rateLimits)
      .where(lt(rateLimits.windowStart, new Date(now.getTime() - PURGE_AFTER_MS)));
  }

  if (row.count > limit) {
    const retryAfterSeconds = Math.ceil((windowStart.getTime() + windowMs - now.getTime()) / 1000);
    throw new DomainError("RATE_LIMITED", "Too many attempts", { retryAfterSeconds });
  }
}
