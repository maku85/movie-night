import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { requireGroupList } from "@/lib/auth/guards";
import { NewGroupForm } from "./new-group-form";

export const metadata: Metadata = { title: "Crea un gruppo" };

export default async function NewGroupPage() {
  const { memberships } = await requireGroupList();
  // Only whoever administers a group can make another (MG-1); the action checks it again.
  if (!memberships.some((membership) => membership.role === "ADMIN")) {
    redirect("/groups");
  }
  return (
    <>
      <PageHeader
        title="Crea un gruppo"
        description="Sarai l'amministratore del nuovo gruppo. Liste, serate e membri sono separati da quelli degli altri tuoi gruppi."
      />
      <NewGroupForm />
    </>
  );
}
