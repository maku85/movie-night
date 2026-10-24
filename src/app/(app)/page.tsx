import { redirect } from "next/navigation";
import { requireLandingPath } from "@/lib/auth/guards";

// The PWA starts here (start_url): it only decides where to go (MG-6).
export default async function LandingPage() {
  redirect(await requireLandingPath());
}
