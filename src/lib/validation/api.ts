import { z } from "zod";
import { MAX_INVITATION_DAYS } from "@/lib/constants";

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1, "Inserisci un nome.").max(80, "Massimo 80 caratteri."),
});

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

export const drawSchema = z.object({ scheduledFor: scheduledFor.optional() });

export const chooseSchema = z.object({
  tmdbId: z.int().positive(),
  scheduledFor: scheduledFor.optional(),
});
