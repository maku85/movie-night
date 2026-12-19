import { describe, expect, it } from "vitest";
import { COUNTRIES, isCountryCode, isTimeZone } from "@/lib/regions";
import { settingsSchema } from "@/lib/validation/api";

describe("regions", () => {
  it("lists real countries by Italian name, without ICU's groupings", () => {
    expect(COUNTRIES).toContainEqual(["IT", "Italia"]);
    expect(isCountryCode("ES")).toBe(true);
    for (const code of ["EU", "UN", "ZZ", "XA", "it", "ITA"]) {
      expect(isCountryCode(code)).toBe(false);
    }
    const names = COUNTRIES.map(([, name]) => name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "it-IT")));
  });

  it("knows IANA time zones only", () => {
    expect(isTimeZone("Europe/Rome")).toBe(true);
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
  });

  it("validates country and time zone in the settings", () => {
    expect(settingsSchema.safeParse({ countryCode: "ES", timezone: "Europe/Madrid" }).success).toBe(
      true,
    );
    expect(settingsSchema.safeParse({ countryCode: "XX" }).success).toBe(false);
    expect(settingsSchema.safeParse({ timezone: "Rome" }).success).toBe(false);
  });
});
