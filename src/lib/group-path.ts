// The group is always in the URL (MG-3): pages live under /g/[slug], the API under /api/g/[slug].
// Every internal link, redirect and fetch builds its path here, never by hand.

const encode = (slug: string) => encodeURIComponent(slug);

/** A page of the group: `groupPath("beta", "/catalog?page=2")` is `/g/beta/catalog?page=2`. */
export function groupPath(slug: string, path = "/"): string {
  const rest = path === "/" ? "" : path;
  return `/g/${encode(slug)}${rest}`;
}

/** An API route of the group. */
export function groupApiPath(slug: string, path: string): string {
  return `/api/g/${encode(slug)}${path}`;
}

/**
 * The part of a pathname below the group: `/g/beta/catalog` is `/catalog` and `/g/beta` is `/`.
 * A pathname outside the group (the profile) is returned as it is.
 */
export function pathInGroup(pathname: string, slug: string): string {
  const prefix = groupPath(slug);
  if (pathname === prefix) {
    return "/";
  }
  return pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : pathname;
}
