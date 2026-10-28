import { captureException } from "@sentry/nextjs";
import { ZodError } from "zod";
import { DomainError } from "@/lib/errors";
import { TmdbError, type TmdbErrorKind } from "@/lib/tmdb/types";

/** TMDB failures that mean our request or our parsing is wrong, not that TMDB is down. */
const TMDB_BUGS: readonly TmdbErrorKind[] = ["unauthorized", "bad_request", "invalid_response"];

/**
 * Whether an error is a bug worth a Sentry event. Refusals the app answers on purpose (a domain
 * error, invalid input) and outages it cannot fix (TMDB down or rate limited) are not: on the
 * free plan they would spend the quota and bury the real bugs.
 */
export function isUnexpected(error: unknown): boolean {
  if (error instanceof DomainError) return error.code === "INTERNAL";
  if (error instanceof ZodError) return false;
  if (error instanceof TmdbError) return TMDB_BUGS.includes(error.kind);
  return true;
}

/** Sends the error to Sentry when it is a bug; does nothing without a DSN. */
export function reportUnexpected(error: unknown): void {
  if (isUnexpected(error)) {
    captureException(error);
  }
}
