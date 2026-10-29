import { reportUnexpected } from "@/lib/monitoring/report";
import { TmdbError } from "@/lib/tmdb/types";

const STATUS_BY_CODE = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_A_MEMBER: 403,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  LAST_ADMIN: 409,
  GROUP_FULL: 409,
  GROUP_LIMIT_REACHED: 409,
  RECOVERY_NOT_ALLOWED: 409,
  RECOVERY_ACCOUNT_IN_USE: 409,
  ALREADY_MEMBER: 409,
  USERNAME_TAKEN: 409,
  INVITATION_INVALID: 404,
  INVITATION_EXPIRED: 410,
  INVITATION_USED: 409,
  INVITATION_REVOKED: 410,
  BOOTSTRAP_COMPLETED: 409,
  BOOTSTRAP_SECRET_INVALID: 403,
  SCREENING_ACTIVE: 409,
  INVALID_SCREENING_TRANSITION: 409,
  DRAW_NOT_ALLOWED: 409,
  MOVIE_ALREADY_WATCHED: 409,
  MOVIE_ALREADY_SELECTED: 409,
  MOVIE_NOT_AVAILABLE: 409,
  NO_OTHER_MOVIE: 409,
  FEATURE_DISABLED: 409,
  SCREENING_NOT_WATCHED: 409,
  NOT_ATTENDED: 409,
  THEME_LOCKED: 409,
  MEMBER_DRAW_LOCKED: 409,
  NO_EVENING_DATE: 409,
  FEATURE_DEPENDENCY: 409,
  RATE_LIMITED: 429,
  CATALOG_UNAVAILABLE: 503,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof STATUS_BY_CODE;

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.details = details;
  }

  get status(): number {
    return STATUS_BY_CODE[this.code];
  }
}

const MESSAGES_IT: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Devi accedere per continuare.",
  FORBIDDEN: "Non hai i permessi per questa operazione.",
  NOT_A_MEMBER: "Non fai parte del gruppo.",
  NOT_FOUND: "Elemento non trovato.",
  VALIDATION_ERROR: "I dati inseriti non sono validi.",
  LAST_ADMIN: "Deve restare almeno un amministratore.",
  GROUP_FULL: "Il gruppo ha raggiunto il numero massimo di membri.",
  GROUP_LIMIT_REACHED: "Hai raggiunto il numero massimo di gruppi che puoi creare.",
  RECOVERY_NOT_ALLOWED:
    "Questa persona fa parte anche di gruppi che non amministri: il recupero va fatto da un admin di tutti i suoi gruppi.",
  RECOVERY_ACCOUNT_IN_USE:
    "Questo account fa già parte di un gruppo: per recuperare l'accesso usa un account nuovo.",
  ALREADY_MEMBER: "Fai già parte del gruppo.",
  USERNAME_TAKEN: "Questo nome utente è già in uso. Scegline un altro.",
  INVITATION_INVALID: "L'invito non è valido.",
  INVITATION_EXPIRED: "L'invito è scaduto.",
  INVITATION_USED: "L'invito è già stato usato.",
  INVITATION_REVOKED: "L'invito è stato revocato.",
  BOOTSTRAP_COMPLETED: "Il gruppo è già stato creato.",
  BOOTSTRAP_SECRET_INVALID: "Codice di configurazione non valido.",
  INVALID_SCREENING_TRANSITION: "Questa proiezione è già chiusa: non si può più modificare.",
  SCREENING_ACTIVE:
    "C'è già un film selezionato: chiudi quella proiezione prima di sceglierne un altro.",
  DRAW_NOT_ALLOWED: "Con questo metodo di selezione il film non si estrae: sceglilo a mano.",
  MOVIE_ALREADY_WATCHED: "Questo film è già stato visto dal gruppo.",
  MOVIE_ALREADY_SELECTED: "Questo è il film della settimana: non si può più proporre.",
  MOVIE_NOT_AVAILABLE: "Questo film non è disponibile sui servizi del gruppo.",
  NO_OTHER_MOVIE:
    "Non c’è un altro film estraibile: resta quello attuale. Aspetta altre proposte o scegli a mano.",
  FEATURE_DISABLED: "Questa funzione non è attiva per il gruppo.",
  SCREENING_NOT_WATCHED: "Si può votare solo un film già visto.",
  NOT_ATTENDED: "Puoi votare solo se eri presente alla serata.",
  THEME_LOCKED:
    "Con una proiezione attiva il tema non si può cambiare: chiudi prima la proiezione.",
  MEMBER_DRAW_LOCKED:
    "Con una proiezione attiva il partecipante non si può cambiare: chiudi prima la proiezione.",
  NO_EVENING_DATE:
    "La data della serata non è stata ancora decisa, oppure è cambiata: ricarica la pagina.",
  FEATURE_DEPENDENCY:
    "Questa funzione dipende da un’altra: attiva prima quella richiesta, oppure spegni prima quelle che ne dipendono.",
  RATE_LIMITED: "Troppi tentativi. Riprova tra qualche minuto.",
  CATALOG_UNAVAILABLE: "Il catalogo dei film non è raggiungibile al momento. Riprova tra poco.",
  INTERNAL: "Qualcosa è andato storto. Riprova più tardi.",
};

/**
 * Message to show to end users, in Italian. Server actions and pages turn every caught error into
 * one here, so this is also where a bug is reported to Sentry instead of being swallowed.
 */
export function userMessage(error: unknown): string {
  reportUnexpected(error);
  if (error instanceof DomainError) {
    return MESSAGES_IT[error.code];
  }
  if (error instanceof TmdbError) {
    return MESSAGES_IT[error.kind === "not_found" ? "NOT_FOUND" : "CATALOG_UNAVAILABLE"];
  }
  return MESSAGES_IT.INTERNAL;
}

/** Converts the public API error shape to text suitable for the Italian UI. */
export function apiErrorMessage(value: unknown): string {
  if (typeof value !== "object" || value === null || !("code" in value)) {
    return MESSAGES_IT.INTERNAL;
  }
  const code = value.code;
  return typeof code === "string" && code in MESSAGES_IT
    ? MESSAGES_IT[code as ErrorCode]
    : MESSAGES_IT.INTERNAL;
}
