import { z } from "zod";
import { USERNAME_PATTERN } from "@/lib/auth/username";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    USERNAME_PATTERN,
    "Il nome utente deve avere da 3 a 20 caratteri: lettere, numeri o trattino basso.",
  );

export const signInSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Inserisci il nome utente.")
    .max(100, "Nome utente troppo lungo."),
  password: z.string().min(1, "Inserisci la password."),
});

export const signUpSchema = z.object({
  username: usernameSchema,
  name: z.string().trim().min(1, "Inserisci il tuo nome.").max(80, "Massimo 80 caratteri."),
  password: z
    .string()
    .min(8, "La password deve avere almeno 8 caratteri.")
    .max(128, "La password può avere al massimo 128 caratteri."),
});

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
