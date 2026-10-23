import { describe, expect, it } from "vitest";
import { AUDIT_ACTIONS, AUDIT_LABELS, auditLabel } from "@/lib/audit-actions";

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
