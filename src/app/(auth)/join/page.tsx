import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { AuthCardTitle } from "@/components/layout/auth-card-title";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { requireIdentity } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { hasAnyGroup, listMemberships } from "@/services/access-service";

export const metadata: Metadata = { title: "Serve un invito" };

export default async function JoinPage() {
  const { profile } = await requireIdentity();
  const db = getDb();
  if ((await listMemberships(db, profile.id)).length > 0) {
    redirect("/");
  }
  if (!(await hasAnyGroup(db))) {
    redirect("/setup");
  }

  return (
    <Card>
      <CardHeader>
        <AuthCardTitle>Serve un invito</AuthCardTitle>
        <CardDescription>
          Il tuo account è pronto, ma non fai ancora parte di nessun gruppo. Chiedi a un
          amministratore il link d'invito e aprilo da questo dispositivo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SignOutButton />
      </CardContent>
    </Card>
  );
}
