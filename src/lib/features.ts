export const FEATURES = ["ATTENDANCE", "RATINGS", "STATS", "THEME", "VARIETY"] as const;

export type Feature = (typeof FEATURES)[number];

export type FeatureInfo = {
  label: string;
  description: string;
  /** Features that must be on for this one to be on. */
  requires: readonly Feature[];
};

export const FEATURE_INFO: Record<Feature, FeatureInfo> = {
  ATTENDANCE: {
    label: "Presenze",
    description:
      "I membri rispondono “Ci sono / Forse / Non ci sono” alla serata, e dopo la visione dicono chi c’era davvero.",
    requires: [],
  },
  RATINGS: {
    label: "Valutazioni",
    description:
      "Dopo la visione chi c’era dà un voto da 1 a 5 con un commento facoltativo. I voti sono visibili per nome.",
    requires: ["ATTENDANCE"],
  },
  STATS: {
    label: "Statistiche",
    description:
      "Una pagina con i film visti, le ore di cinema, i generi, i servizi usati e chi partecipa di più. Si calcola da ciò che c’è già; con presenze e valutazioni attive mostra anche quelli.",
    requires: [],
  },
  THEME: {
    label: "Serata a tema",
    description:
      "L’admin annuncia il tema della prossima serata (generi, decennio, durata massima): i membri propongono film a tema e l’estrazione sceglie solo tra quelli che lo rispettano.",
    requires: [],
  },
  VARIETY: {
    label: "Anti-ripetizione dei generi",
    description:
      "L’estrazione rende meno probabili i film dei generi visti nelle ultime serate. Nessun film viene escluso; non vale con l’estrazione uniforme.",
    requires: [],
  },
};

export function isFeature(value: unknown): value is Feature {
  return typeof value === "string" && (FEATURES as readonly string[]).includes(value);
}

/** Features that need `feature` and so must be off before it can be turned off. */
export function dependentsOf(feature: Feature): Feature[] {
  return FEATURES.filter((other) => FEATURE_INFO[other].requires.includes(feature));
}
