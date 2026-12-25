import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCardTitle } from "@/components/layout/auth-card-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getAuthUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { getServerEnv } from "@/lib/env/server";
import { safeNextPath } from "@/lib/security/redirect";
import { registrationAllowed } from "@/services/account-service";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Accedi" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const target = typeof next === "string" ? safeNextPath(next) : null;

  if (await getAuthUser()) {
    redirect(target ?? "/");
  }

  return (
    <Card>
      <CardHeader>
        <AuthCardTitle>Accedi</AuthCardTitle>
      </CardHeader>
      <CardContent>
        <LoginForm
          next={target}
          canRegister={
            await registrationAllowed(getDb(), getServerEnv().REGISTRATION, target ?? "/")
          }
        />
      </CardContent>
    </Card>
  );
}
