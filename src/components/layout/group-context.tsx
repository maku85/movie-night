"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentProps, createContext, type ReactNode, useContext } from "react";
import { groupApiPath, groupPath, pathInGroup } from "@/lib/group-path";

type GroupContextValue = { slug: string };

const GroupContext = createContext<GroupContextValue | null>(null);

/**
 * Tells the client components which group they are shown in. It only builds paths: the server
 * decides what the request may do from the slug in the URL, never from this value.
 */
export function GroupProvider({ slug, children }: { slug: string; children: ReactNode }) {
  return <GroupContext value={{ slug }}>{children}</GroupContext>;
}

export function useGroup() {
  const value = useContext(GroupContext);
  if (!value) {
    throw new Error("useGroup must be used inside a GroupProvider");
  }
  const { slug } = value;
  return {
    slug,
    /** A page of the group. */
    path: (path = "/") => groupPath(slug, path),
    /** An API route of the group. */
    api: (path: string) => groupApiPath(slug, path),
  };
}

/** The current pathname without the `/g/[slug]` prefix, so `/g/beta/catalog` reads `/catalog`. */
export function useGroupPathname(): string {
  const { slug } = useGroup();
  return pathInGroup(usePathname(), slug);
}

type GroupLinkProps = Omit<ComponentProps<typeof Link>, "href"> & { href: string };

/** A link to a page of the group: `href` is written without the `/g/[slug]` prefix. */
export function GroupLink({ href, ...props }: GroupLinkProps) {
  const { path } = useGroup();
  return <Link href={path(href)} {...props} />;
}
