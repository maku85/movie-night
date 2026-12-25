import { z } from "zod";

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
