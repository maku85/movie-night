import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { AuthCardTitle } from "@/components/layout/auth-card-title";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { requireSignedIn } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Serve un invito" };

export default async function JoinPage() {
  const { access } = await requireSignedIn();
  if (access.status === "member") {
    redirect("/");
  }
  if (access.status === "no-group") {
    redirect("/setup");
  }

  return (
    <Card>
      <CardHeader>
        <AuthCardTitle>Serve un invito</AuthCardTitle>
        <CardDescription>
          Il tuo account è pronto, ma non fai ancora parte del gruppo. Chiedi a un amministratore il
          link d'invito e aprilo da questo dispositivo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SignOutButton />
      </CardContent>
    </Card>
  );
}
