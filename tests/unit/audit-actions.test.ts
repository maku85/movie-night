import { describe, expect, it } from "vitest";
import {
  AUDIT_ACTIONS,
  AUDIT_LABELS,
  auditDetails,
  auditEntityLabel,
  auditLabel,
} from "@/lib/audit-actions";

describe("audit labels", () => {
  it("has a readable label for every action the code can record", () => {
    for (const action of AUDIT_ACTIONS) {
      expect(AUDIT_LABELS[action].trim().length, action).toBeGreaterThan(0);
      expect(auditLabel(action)).toBe(AUDIT_LABELS[action]);
    }
  });

  it("shows an unknown action as it is instead of failing", () => {
    expect(auditLabel("something.new")).toBe("something.new");
  });
});

describe("audit entity and details", () => {
  const format = { dateTime: (iso: string) => `<${iso}>`, weekday: (day: number) => `d${day}` };

  it("translates the entity type and keeps unknown ones", () => {
    expect(auditEntityLabel("screening")).toBe("Proiezione");
    expect(auditEntityLabel("group")).toBe("Gruppo");
    expect(auditEntityLabel("other")).toBe("other");
  });

  it("describes a settings change without raw values", () => {
    const lines = auditDetails(
      "settings.updated",
      {
        changes: {
          selectionMethod: { from: "WEIGHTED", to: "UNIFORM" },
          includeRentals: { from: false, to: true },
          screeningDayOfWeek: { from: null, to: 4 },
        },
      },
      format,
    );
    expect(lines).toEqual([
      { label: "Metodo di selezione", value: "Estrazione ponderata → Estrazione uniforme" },
      { label: "Noleggio e acquisto", value: "No → Sì" },
      { label: "Giorno della serata", value: "Non impostato → d4" },
    ]);
  });

  it("shows the reason of a cancellation and hides ids", () => {
    expect(auditDetails("screening.cancelled", { reason: "Maltempo" }, format)).toEqual([
      { label: "Motivo", value: "Maltempo" },
    ]);
    expect(auditDetails("member.joined", { invitationId: "abc" }, format)).toEqual([]);
    expect(auditDetails("selection.drawn", { movieId: "x", method: "UNIFORM" }, format)).toEqual([
      { label: "Metodo", value: "Estrazione uniforme" },
    ]);
  });

  it("formats dates of a postponement", () => {
    expect(
      auditDetails("screening.postponed", { from: null, to: "2026-03-05T20:00:00Z" }, format),
    ).toEqual([
      { label: "Da", value: "Non impostata" },
      { label: "A", value: "<2026-03-05T20:00:00Z>" },
    ]);
  });
});
