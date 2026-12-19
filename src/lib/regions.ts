/**
 * Countries and time zones a group can pick, from the runtime's ICU data: no list to maintain.
 * TMDB has streaming data for most countries, not all; for the others the catalog of services
 * comes back empty and the admin sees it on the services page.
 */

// Codes ICU names that are not countries.
const NOT_COUNTRIES = new Set(["EU", "EZ", "QO", "UN", "XA", "XB", "ZZ"]);
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function buildCountries(): [code: string, name: string][] {
  const names = new Intl.DisplayNames("it-IT", { type: "region", fallback: "none" });
  const countries: [string, string][] = [];
  for (const first of LETTERS) {
    for (const second of LETTERS) {
      const code = first + second;
      const name = names.of(code);
      if (name && !NOT_COUNTRIES.has(code)) countries.push([code, name]);
    }
  }
  return countries.sort((a, b) => a[1].localeCompare(b[1], "it-IT"));
}

/** `[code, name]` pairs, ISO 3166-1 alpha-2, sorted by Italian name. */
export const COUNTRIES: readonly [string, string][] = buildCountries();
const COUNTRY_CODES = new Set(COUNTRIES.map(([code]) => code));

/** IANA time zones, canonical names only (`Europe/Rome`, not aliases). */
export const TIME_ZONES: readonly string[] = Intl.supportedValuesOf("timeZone");
const TIME_ZONE_SET = new Set(TIME_ZONES);

export const isCountryCode = (code: string) => COUNTRY_CODES.has(code);
export const isTimeZone = (zone: string) => TIME_ZONE_SET.has(zone);
