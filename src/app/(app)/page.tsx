import { redirect } from "next/navigation";
import { requireLandingGroup } from "@/lib/auth/guards";
import { groupPath } from "@/lib/group-path";

// The PWA starts here (start_url): it only decides which group to open (MG-6).
export default async function LandingPage() {
  const { slug } = await requireLandingGroup();
  redirect(groupPath(slug));
}
