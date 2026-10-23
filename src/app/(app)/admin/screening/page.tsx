import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/guards";

/** The screening page lives at /admin/selections; this older address only forwards there. */
export default async function AdminScreeningRedirect() {
  await requireAdmin();
  redirect("/admin/selections");
}
