import { z } from "zod";

export const signInSchema = z.object({
  email: z.email("Inserisci un indirizzo email valido."),
  password: z.string().min(1, "Inserisci la password."),
});

export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Inserisci il tuo nome.").max(80, "Massimo 80 caratteri."),
  email: z.email("Inserisci un indirizzo email valido."),
  password: z
    .string()
    .min(8, "La password deve avere almeno 8 caratteri.")
    .max(128, "La password può avere al massimo 128 caratteri."),
});

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
