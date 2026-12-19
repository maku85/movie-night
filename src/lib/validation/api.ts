import { z } from "zod";
import { AVATAR_COLOR_IDS } from "@/lib/avatar-colors";
import { CREATURE_SEED_PATTERN } from "@/lib/avatar-creature";
import { MAX_INVITATION_DAYS } from "@/lib/constants";
import { isCountryCode, isTimeZone } from "@/lib/regions";

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1, "Inserisci un nome.").max(80, "Massimo 80 caratteri."),
});

export const avatarSchema = z.object({
  avatarColor: z.enum(AVATAR_COLOR_IDS).nullable(),
  avatarCreature: z.string().regex(CREATURE_SEED_PATTERN).nullable(),
});

/** The API takes either or both: at least one field must be present. */
export const profilePatchSchema = profileUpdateSchema
  .partial()
  .extend(avatarSchema.partial().shape)
  .refine(
    (value) =>
      value.displayName !== undefined ||
      value.avatarColor !== undefined ||
      value.avatarCreature !== undefined,
    {
      message: "Nothing to update.",
    },
  );

export const createInvitationSchema = z.object({
  expiresInDays: z.int().min(1).max(MAX_INVITATION_DAYS).optional(),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(16).max(200),
});

export const changeRoleSchema = z.object({
  role: z.enum(["ADMIN", "MEMBER"]),
});

export const uuidParam = z.uuid();

export const addToWatchlistSchema = z.object({
  tmdbId: z.int().positive(),
});

// ISO 8601 with an explicit offset or `Z`, e.g. 2026-03-05T21:00:00+01:00.
const scheduledFor = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const drawSchema = z.object({
  scheduledFor: scheduledFor.optional(),
  /** Anti-repetition of genres; left out, it follows the group's settings. */
  avoidRepeats: z.boolean().optional(),
  /** Members who are away tonight: the movies only they proposed stay out of this draw. */
  absentIds: z.array(z.uuid()).max(50).optional(),
  /** TMDB genres left out of this draw by hand; movies with any of them cannot be drawn. */
  excludedGenreIds: z.array(z.int().positive()).max(30).optional(),
  /** Longest runtime, in minutes, a movie may have to come out of this draw. */
  maxRuntime: z.int().min(30).max(600).optional(),
});

export const memberDrawSchema = z.object({
  /** Members taken out of this draw by hand. */
  excludedIds: z.array(z.uuid()).max(50).default([]),
});

/** The date announced for the next evening, before its movie is picked. */
export const screeningDateSchema = z.object({ scheduledFor });

export const chooseSchema = z.object({
  tmdbId: z.int().positive(),
  scheduledFor: scheduledFor.optional(),
});

export const postponeSchema = z.object({
  scheduledFor,
  reason: z.string().trim().max(500).optional(),
});

/** Another draw takes nothing: the movie, method, theme and date come from the screening. */
export const redrawSchema = z.object({});

export const watchedSchema = z.object({ watchedAt: scheduledFor.optional() });

/** Cancelling must be confirmed explicitly; the reason is optional. */
export const cancelSchema = z.object({
  confirm: z.literal(true),
  reason: z.string().trim().max(500).optional(),
});

export const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const settingsSchema = z
  .object({
    selectionMethod: z.enum(["WEIGHTED", "UNIFORM", "ADMIN_CHOICE"]).optional(),
    includeRentals: z.boolean().optional(),
    /** 1 = Monday ... 7 = Sunday, or null for "no usual day". */
    screeningDayOfWeek: z.int().min(1).max(7).nullable().optional(),
    /** `HH:MM`, local time in the group's time zone, or null. */
    screeningTime: z.string().regex(HH_MM, "Usa il formato HH:MM.").nullable().optional(),
    /** ISO 3166-1 alpha-2: decides which streaming catalog the group sees. */
    countryCode: z.string().refine(isCountryCode, "Scegli un paese dall’elenco.").optional(),
    /** IANA name, e.g. `Europe/Rome`. */
    timezone: z.string().refine(isTimeZone, "Scegli un fuso orario dall’elenco.").optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" });

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Inserisci il nome del gruppo.")
    .max(120, "Massimo 120 caratteri."),
});

export const deleteGroupSchema = z.object({
  confirmName: z.string().max(200),
});

export const renameGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Inserisci il nome del gruppo.")
    .max(120, "Massimo 120 caratteri."),
});

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

export const attendanceSchema = z.object({ status: z.enum(["YES", "NO", "MAYBE"]) });

export const RATING_COMMENT_MAX = 280;

export const ratingSchema = z.object({
  score: z.int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(RATING_COMMENT_MAX, `Massimo ${RATING_COMMENT_MAX} caratteri.`)
    .nullish()
    .transform((value) => value || null),
});
