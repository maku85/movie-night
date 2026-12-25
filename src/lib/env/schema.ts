import { z } from "zod";
import { isCountryCode, isTimeZone } from "@/lib/regions";

const limit = (fallback: number, max: number) =>
  z.coerce.number().int().min(1).max(max).default(fallback);

const requiredString = (name: string) =>
  z.string({ error: `${name} is required` }).min(1, `${name} is required`);

export const serverEnvSchema = z.object({
  DATABASE_URL: requiredString("DATABASE_URL").refine(
    (value) => /^postgres(ql)?:\/\//.test(value),
    "DATABASE_URL must start with postgres:// or postgresql://",
  ),
  TMDB_API_TOKEN: requiredString("TMDB_API_TOKEN"),
  TMDB_API_BASE_URL: z.url().default("https://api.themoviedb.org/3"),
  // One per installation: movie titles and plots are stored once and shared by every group.
  TMDB_LANGUAGE: z
    .string()
    .regex(/^[a-z]{2}-[A-Z]{2}$/, "TMDB_LANGUAGE must look like it-IT or en-US")
    .default("it-IT"),
  APP_URL: z.url({ error: "APP_URL must be a valid URL" }),
  // invite-only: an account can be created only from a valid invitation link (or for the very
  // first admin, before any group exists).
  REGISTRATION: z.enum(["open", "invite-only"]).default("open"),
  // What a new group starts with; its admins can change both in the settings.
  DEFAULT_COUNTRY: z
    .string()
    .refine(isCountryCode, "DEFAULT_COUNTRY must be an ISO 3166-1 code such as IT")
    .default("IT"),
  DEFAULT_TIMEZONE: z
    .string()
    .refine(isTimeZone, "DEFAULT_TIMEZONE must be an IANA time zone such as Europe/Rome")
    .default("Europe/Rome"),
  MAX_GROUP_MEMBERS: limit(8, 50),
  // Per person, in all and in a day.
  MAX_CREATED_GROUPS: limit(5, 100),
  GROUPS_CREATED_PER_DAY: limit(3, 100),
  BOOTSTRAP_SECRET: requiredString("BOOTSTRAP_SECRET").min(
    32,
    "BOOTSTRAP_SECRET must be at least 32 characters",
  ),
  NEON_AUTH_BASE_URL: z.url({ error: "NEON_AUTH_BASE_URL must be a valid URL" }),
  NEON_AUTH_COOKIE_SECRET: requiredString("NEON_AUTH_COOKIE_SECRET").min(
    32,
    "NEON_AUTH_COOKIE_SECRET must be at least 32 characters",
  ),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export type EnvParseResult = { ok: true; env: ServerEnv } | { ok: false; issues: string[] };

export function parseServerEnv(source: Record<string, string | undefined>): EnvParseResult {
  // Empty values (`NAME=` in .env) count as unset.
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ""),
  );
  const result = serverEnvSchema.safeParse(cleaned);
  if (result.success) {
    return { ok: true, env: result.data };
  }
  return {
    ok: false,
    issues: result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
  };
}
