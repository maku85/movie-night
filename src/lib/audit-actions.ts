import { FEATURE_INFO, isFeature } from "@/lib/features";
import { countryName } from "@/lib/format";
import { themeLabel } from "@/lib/selection/theme";
import { storedThemeSchema } from "@/lib/validation/features";

export const AUDIT_ACTIONS = [
  "group.bootstrapped",
  "group.created",
  "group.renamed",
  "invitation.created",
  "invitation.revoked",
  "member.joined",
  "member.role_changed",
  "member.removed",
  "member.left",
  "member.recovery_created",
  "member.recovered",
  "providers.updated",
  "settings.updated",
  "feature.enabled",
  "feature.disabled",
  "feature.configured",
  "theme.announced",
  "theme.cleared",
  "member_draw.announced",
  "member_draw.cleared",
  "screening_date.announced",
  "screening_date.cleared",
  "selection.drawn",
  "selection.chosen",
  "screening.postponed",
  "screening.watched",
  "screening.cancelled",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** What the administrative history shows for each action. */
export const AUDIT_LABELS: Record<AuditAction, string> = {
  "group.bootstrapped": "Gruppo creato",
  "group.created": "Gruppo creato",
  "group.renamed": "Gruppo rinominato",
  "invitation.created": "Invito creato",
  "invitation.revoked": "Invito revocato",
  "member.joined": "Nuovo membro",
  "member.role_changed": "Ruolo modificato",
  "member.removed": "Membro rimosso",
  "member.left": "Membro uscito dal gruppo",
  "member.recovery_created": "Link di recupero creato",
  "member.recovered": "Accesso recuperato",
  "providers.updated": "Servizi di streaming modificati",
  "settings.updated": "Impostazioni modificate",
  "feature.enabled": "Funzione attivata",
  "feature.disabled": "Funzione disattivata",
  "feature.configured": "Funzione configurata",
  "theme.announced": "Tema annunciato",
  "theme.cleared": "Tema tolto",
  "member_draw.announced": "Partecipante estratto",
  "member_draw.cleared": "Partecipante tolto",
  "screening_date.announced": "Data della serata annunciata",
  "screening_date.cleared": "Data della serata tolta",
  "selection.drawn": "Film estratto",
  "selection.chosen": "Film scelto a mano",
  "screening.postponed": "Proiezione posticipata",
  "screening.watched": "Film segnato come visto",
  "screening.cancelled": "Selezione annullata",
};

export function auditLabel(action: string): string {
  return (AUDIT_LABELS as Record<string, string>)[action] ?? action;
}

const ENTITY_LABELS: Record<string, string> = {
  group: "Gruppo",
  group_settings: "Impostazioni",
  group_feature: "Funzione",
  invitation: "Invito",
  membership: "Membro",
  screening: "Proiezione",
};

export function auditEntityLabel(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType;
}

const METHOD_LABELS: Record<string, string> = {
  WEIGHTED: "Estrazione ponderata",
  UNIFORM: "Estrazione uniforme",
  ADMIN_CHOICE: "Scelta diretta dell’admin",
};

const ROLE_LABELS: Record<string, string> = { ADMIN: "Amministratore", MEMBER: "Membro" };

const SETTING_LABELS: Record<string, string> = {
  selectionMethod: "Metodo di selezione",
  includeRentals: "Noleggio e acquisto",
  screeningDayOfWeek: "Giorno della serata",
  screeningTime: "Ora della serata",
  timezone: "Fuso orario",
  countryCode: "Paese",
};

export type AuditDetail = { label: string; value: string };

function settingValue(key: string, value: unknown, formatWeekday: (day: number) => string) {
  if (value === null || value === undefined) {
    return "Non impostato";
  }
  if (key === "selectionMethod") {
    return METHOD_LABELS[String(value)] ?? String(value);
  }
  if (key === "includeRentals") {
    return value ? "Sì" : "No";
  }
  if (key === "screeningDayOfWeek" && typeof value === "number") {
    return formatWeekday(value);
  }
  if (key === "countryCode" && typeof value === "string") {
    return countryName(value);
  }
  return String(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The details of an audit entry as readable lines. Ids carry no meaning for a reader, so only
 * what a person can act on is shown; dates and weekdays are formatted by the caller.
 */
export function auditDetails(
  action: string,
  details: Record<string, unknown>,
  format: { dateTime: (iso: string) => string; weekday: (day: number) => string },
): AuditDetail[] {
  const lines: AuditDetail[] = [];
  const date = (value: unknown) =>
    typeof value === "string" ? format.dateTime(value) : "Non impostata";
  switch (action) {
    case "member.role_changed":
      lines.push({
        label: "Ruolo",
        value: `${ROLE_LABELS[String(details.from)] ?? details.from} → ${ROLE_LABELS[String(details.to)] ?? details.to}`,
      });
      break;
    case "group.renamed":
      if (typeof details.from === "string" && typeof details.to === "string") {
        lines.push({ label: "Nome", value: `${details.from} → ${details.to}` });
      }
      break;
    case "member.removed":
    case "member.left":
      if (details.role) {
        lines.push({
          label: "Ruolo",
          value: ROLE_LABELS[String(details.role)] ?? String(details.role),
        });
      }
      break;
    case "invitation.created":
    case "member.recovery_created":
      if (typeof details.expiresAt === "string") {
        lines.push({ label: "Scade", value: format.dateTime(details.expiresAt) });
      }
      break;
    case "selection.drawn":
    case "selection.chosen":
      if (details.method) {
        lines.push({
          label: "Metodo",
          value: METHOD_LABELS[String(details.method)] ?? String(details.method),
        });
      }
      break;
    case "screening_date.announced":
      lines.push({ label: "Data", value: date(details.scheduledFor) });
      break;
    case "screening.postponed":
      lines.push(
        { label: "Da", value: date(details.from) },
        { label: "A", value: date(details.to) },
      );
      break;
    case "screening.watched":
      if (typeof details.watchedAt === "string") {
        lines.push({ label: "Visto il", value: format.dateTime(details.watchedAt) });
      }
      break;
    case "screening.cancelled":
      if (typeof details.reason === "string" && details.reason) {
        lines.push({ label: "Motivo", value: details.reason });
      }
      break;
    case "providers.updated": {
      const added = Array.isArray(details.added) ? details.added.length : 0;
      const removed = Array.isArray(details.removed) ? details.removed.length : 0;
      if (added > 0) {
        lines.push({ label: "Aggiunti", value: String(added) });
      }
      if (removed > 0) {
        lines.push({ label: "Rimossi", value: String(removed) });
      }
      break;
    }
    case "feature.enabled":
    case "feature.disabled":
    case "feature.configured":
      if (isFeature(details.feature)) {
        lines.push({ label: "Funzione", value: FEATURE_INFO[details.feature].label });
      }
      break;
    case "theme.announced": {
      const theme = storedThemeSchema.safeParse(details.theme);
      if (theme.success) {
        lines.push({ label: "Tema", value: themeLabel(theme.data) });
        if (typeof details.drawnGenre === "string") {
          lines.push({ label: "Genere", value: "Estratto a sorte" });
        }
      }
      break;
    }
    case "member_draw.announced":
      if (typeof details.member === "string") {
        lines.push({ label: "Partecipante", value: details.member });
      }
      if (Array.isArray(details.excludedMembers) && details.excludedMembers.length > 0) {
        lines.push({ label: "Tolti a mano", value: details.excludedMembers.join(", ") });
      }
      break;
    case "settings.updated":
      if (isRecord(details.changes)) {
        for (const [key, change] of Object.entries(details.changes)) {
          if (!isRecord(change)) {
            continue;
          }
          lines.push({
            label: SETTING_LABELS[key] ?? key,
            value: `${settingValue(key, change.from, format.weekday)} → ${settingValue(key, change.to, format.weekday)}`,
          });
        }
      }
      if (Array.isArray(details.removedProviders) && details.removedProviders.length > 0) {
        lines.push({ label: "Servizi tolti", value: details.removedProviders.join(", ") });
      }
      break;
  }
  return lines;
}
