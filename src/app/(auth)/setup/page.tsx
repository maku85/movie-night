import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { AuthCardTitle } from "@/components/layout/auth-card-title";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { requireSignedIn } from "@/lib/auth/guards";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "Configurazione iniziale" };

export default async function SetupPage() {
  const { access } = await requireSignedIn();
  if (access.status !== "no-group") {
    redirect("/");
  }

  return (
    <Card>
      <CardHeader>
        <AuthCardTitle>Crea il gruppo</AuthCardTitle>
        <CardDescription>
          Diventerai il primo amministratore. Serve il codice di configurazione dell'app.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <SetupForm defaultName={access.profile.displayName} />
        <div className="border-border space-y-2 border-t pt-4">
          <p className="text-muted-foreground text-sm">
            Non sei tu a creare il gruppo? Esci e aspetta il link d'invito.
          </p>
          <SignOutButton />
        </div>
      </CardContent>
    </Card>
  );
}
