import { notFound, redirect } from "next/navigation";
import { requireLandingPath } from "@/lib/auth/guards";

// Addresses from before the group was in the URL (MG-7): bookmarks, the installed app and links
// already shared. They lead to the same page in the group `/` would open, or to the list of groups when
// the person has to choose (MG-6). Keep for at least three
// months after the release, then delete this folder.
const LEGACY_SECTIONS = new Set(["admin", "catalog", "history", "movies", "stats", "watchlist"]);

export default async function LegacyPage({ params, searchParams }: PageProps<"/[...legacy]">) {
  const { legacy } = await params;
  if (!LEGACY_SECTIONS.has(legacy[0])) {
    notFound();
  }
  const landing = await requireLandingPath();
  if (landing === "/groups") {
    redirect(landing);
  }

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(key, item);
    }
  }
  const search = query.size > 0 ? `?${query}` : "";
  redirect(`${landing}/${legacy.map(encodeURIComponent).join("/")}${search}`);
}
