export const AUDIT_ACTIONS = [
  "group.bootstrapped",
  "invitation.created",
  "invitation.revoked",
  "member.joined",
  "member.role_changed",
  "member.removed",
  "providers.updated",
  "settings.updated",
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
  "invitation.created": "Invito creato",
  "invitation.revoked": "Invito revocato",
  "member.joined": "Nuovo membro",
  "member.role_changed": "Ruolo modificato",
  "member.removed": "Membro rimosso",
  "providers.updated": "Servizi di streaming modificati",
  "settings.updated": "Impostazioni modificate",
  "selection.drawn": "Film estratto",
  "selection.chosen": "Film scelto a mano",
  "screening.postponed": "Proiezione posticipata",
  "screening.watched": "Film segnato come guardato",
  "screening.cancelled": "Selezione annullata",
};

export function auditLabel(action: string): string {
  return (AUDIT_LABELS as Record<string, string>)[action] ?? action;
}
