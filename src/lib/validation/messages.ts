import type { z } from "zod";

export function validationMessage(issue: z.core.$ZodIssue): string {
  if (issue.code === "too_small") return "Il valore è troppo piccolo o manca.";
  if (issue.code === "too_big") return "Il valore è troppo grande.";
  if (issue.code === "invalid_format") return "Inserisci un valore nel formato corretto.";
  if (issue.code === "custom") return issue.message;
  return "Controlla il valore inserito.";
}
