const MAX_LENGTH = 500;

/** Accepts only same-site paths, so a `next` parameter cannot redirect to another site. */
export function safeNextPath(value: string | null | undefined, fallback = "/"): string {
  if (!value || value.length > MAX_LENGTH) {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}
