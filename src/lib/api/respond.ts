import "server-only";

import { ZodError, type ZodType } from "zod";
import { getServerEnv } from "@/lib/env/server";
import { DomainError } from "@/lib/errors";
import { reportUnexpected } from "@/lib/monitoring/report";
import { isSameOrigin } from "@/lib/security/origin";
import { TmdbError } from "@/lib/tmdb/types";

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function errorBody(code: string, message: string, details?: unknown) {
  return { code, message, ...(details === undefined ? {} : { details }) };
}

export function errorResponse(error: unknown): Response {
  reportUnexpected(error);
  if (error instanceof DomainError) {
    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    const retryAfter = error.details?.retryAfterSeconds;
    if (typeof retryAfter === "number") {
      headers["Retry-After"] = String(retryAfter);
    }
    return Response.json(errorBody(error.code, error.message, error.details), {
      status: error.status,
      headers,
    });
  }
  if (error instanceof TmdbError) {
    if (error.kind === "not_found") {
      return errorResponse(new DomainError("NOT_FOUND", "Movie not found"));
    }
    // Log the kind only: `unauthorized` means the TMDB token is wrong and someone must notice.
    console.error("TMDB request failed:", error.kind);
    return errorResponse(
      new DomainError("CATALOG_UNAVAILABLE", "The movie catalog is unavailable"),
    );
  }
  if (error instanceof ZodError) {
    return Response.json(errorBody("VALIDATION_ERROR", "Invalid request", error.issues), {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }
  // Log the error type only: driver errors can carry query parameters.
  console.error("Unhandled API error:", error instanceof Error ? error.name : typeof error);
  return Response.json(errorBody("INTERNAL", "Internal error"), {
    status: 500,
    headers: { "Cache-Control": "no-store" },
  });
}

/** Parses a JSON body. With `allowEmpty`, no body at all counts as `{}`. */
export async function readJson<T>(
  request: Request,
  schema: ZodType<T>,
  { allowEmpty = false }: { allowEmpty?: boolean } = {},
): Promise<T> {
  let body: unknown;
  try {
    const text = await request.text();
    body = text.trim() === "" && allowEmpty ? {} : JSON.parse(text);
  } catch {
    throw new DomainError("VALIDATION_ERROR", "Request body must be valid JSON");
  }
  return schema.parse(body);
}

/**
 * Wraps an API handler. Requests that change data must come from the app's own origin: browsers
 * always send `Origin` on them, so a missing or foreign one is rejected.
 */
export async function handleApi(
  request: Request,
  options: { mutating: boolean },
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    if (options.mutating && !isSameOrigin(request, getServerEnv().APP_URL)) {
      throw new DomainError("FORBIDDEN", "Cross-origin request rejected");
    }
    return await handler();
  } catch (error) {
    return errorResponse(error);
  }
}
