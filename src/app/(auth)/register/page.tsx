import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCardTitle } from "@/components/layout/auth-card-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { INVITE_ONLY_MESSAGE } from "@/lib/auth/error-messages";
import { getAuthUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { safeNextPath } from "@/lib/security/redirect";
import { registrationAllowed } from "@/services/account-service";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Registrati" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const { next } = await searchParams;
  const target = typeof next === "string" ? safeNextPath(next) : null;

  if (await getAuthUser()) {
    redirect(target ?? "/");
  }

  return (
    <Card>
      <CardHeader>
        <AuthCardTitle>Crea il tuo account</AuthCardTitle>
      </CardHeader>
      <CardContent>
        {(await registrationAllowed(getDb(), getServerEnv().REGISTRATION, target ?? "/")) ? (
          <RegisterForm next={target} />
        ) : (
          <p className="text-muted-foreground text-sm">{INVITE_ONLY_MESSAGE}</p>
        )}
      </CardContent>
    </Card>
  );
}
