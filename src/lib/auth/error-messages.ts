export const INVITE_ONLY_MESSAGE =
  "Ci si registra solo con un invito: apri il link che ti ha mandato un amministratore del gruppo.";
export const USERNAME_TAKEN_MESSAGE = "Questo nome utente è già in uso. Scegline un altro.";

type AuthFailure = { status?: number; code?: string; message?: string };

/** Italian message for a failed sign-in or sign-up, from the Neon Auth error. */
export function authErrorMessage(error: AuthFailure, action: "sign-in" | "sign-up"): string {
  if (error.status === 429) {
    return "Troppi tentativi. Riprova tra qualche minuto.";
  }
  if (error.status === undefined || error.status >= 500) {
    return "Il servizio di accesso non è disponibile. Riprova più tardi.";
  }
  if (action === "sign-in") {
    return "Nome utente o password non corretti.";
  }
  if (/exist|already|taken/i.test(`${error.code ?? ""} ${error.message ?? ""}`)) {
    return USERNAME_TAKEN_MESSAGE;
  }
  return "Registrazione non riuscita. Controlla i dati e riprova.";
}
