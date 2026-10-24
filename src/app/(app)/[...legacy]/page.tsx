import { notFound, redirect } from "next/navigation";
import { requireLandingGroup } from "@/lib/auth/guards";
import { groupPath } from "@/lib/group-path";

// Addresses from before the group was in the URL (MG-7): bookmarks, the installed app and links
// already shared. They lead to the same page in the group `/` would open. Keep for at least three
// months after the release, then delete this folder.
const LEGACY_SECTIONS = new Set(["admin", "catalog", "history", "movies", "stats", "watchlist"]);

export default async function LegacyPage({ params, searchParams }: PageProps<"/[...legacy]">) {
  const { legacy } = await params;
  if (!LEGACY_SECTIONS.has(legacy[0])) {
    notFound();
  }
  const { slug } = await requireLandingGroup();

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(key, item);
    }
  }
  const search = query.size > 0 ? `?${query}` : "";
  redirect(groupPath(slug, `/${legacy.map(encodeURIComponent).join("/")}${search}`));
}
