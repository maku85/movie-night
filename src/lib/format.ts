export function formatRuntime(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) {
    return null;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Italian enumeration: "a", "a e b", "a, b e c". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) {
    return names[0] ?? "";
  }
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** "Proposto da te e Anna": the viewer first, as "te", then everyone else. */
export function proposersLabel(
  proposers: readonly { profileId: string; displayName: string }[],
  viewerProfileId: string,
): string | null {
  if (proposers.length === 0) {
    return null;
  }
  const mine = proposers.some((p) => p.profileId === viewerProfileId);
  const others = proposers.filter((p) => p.profileId !== viewerProfileId).map((p) => p.displayName);
  return `Proposto da ${joinNames(mine ? ["te", ...others] : others)}`;
}

/** `YYYY-MM-DD` to `YYYY`; null when there is no date. */
export function releaseYear(date: string | null | undefined): string | null {
  return date && /^\d{4}/.test(date) ? date.slice(0, 4) : null;
}
