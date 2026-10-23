// Neon Auth identifies people by email, which this app never asks for: a username becomes a
// synthetic address on a reserved domain (RFC 6761), so it can never receive mail.
export const USERNAME_DOMAIN = "utenti.movie-night.invalid";

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export function usernameToEmail(username: string): string {
  return `${username}@${USERNAME_DOMAIN}`;
}

/** The username behind a synthetic address; null for a real email. */
export function usernameFromEmail(email: string): string | null {
  const suffix = `@${USERNAME_DOMAIN}`;
  const lower = email.toLowerCase();
  if (!lower.endsWith(suffix)) {
    return null;
  }
  const username = lower.slice(0, -suffix.length);
  return USERNAME_PATTERN.test(username) ? username : null;
}

/**
 * A free username close to `name`: accents and punctuation dropped, padded to the minimum length,
 * numbered when taken. Used once, to give a username to accounts that predate them.
 */
export function suggestUsername(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 16) || "utente";
  const padded = base.length >= 3 ? base : `${base}${"_".repeat(3 - base.length)}`;
  if (!taken.has(padded)) {
    return padded;
  }
  for (let n = 2; ; n++) {
    const candidate = `${padded}${n}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}
