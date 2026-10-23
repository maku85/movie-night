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
