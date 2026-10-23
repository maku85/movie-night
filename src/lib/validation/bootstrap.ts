import { z } from "zod";

export const bootstrapInputSchema = z.object({
  authUserId: z.string().trim().min(1),
  displayName: z.string().trim().min(1).max(80),
  groupName: z.string().trim().min(1).max(120),
});

export type BootstrapInput = z.infer<typeof bootstrapInputSchema>;

export const setupFormSchema = z.object({
  groupName: z
    .string()
    .trim()
    .min(1, "Inserisci il nome del gruppo.")
    .max(120, "Massimo 120 caratteri."),
  displayName: z.string().trim().min(1, "Inserisci il tuo nome.").max(80, "Massimo 80 caratteri."),
  secret: z.string().min(1, "Inserisci il codice di configurazione."),
});

export type SetupFormInput = z.infer<typeof setupFormSchema>;
