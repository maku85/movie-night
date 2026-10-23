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
    return "Email o password non corretti.";
  }
  if (/exist|already|taken/i.test(`${error.code ?? ""} ${error.message ?? ""}`)) {
    return "Esiste già un account con questa email.";
  }
  return "Registrazione non riuscita. Controlla i dati e riprova.";
}
