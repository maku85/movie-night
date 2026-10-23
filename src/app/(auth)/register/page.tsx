import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCardTitle } from "@/components/layout/auth-card-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getAuthUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/security/redirect";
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
        <RegisterForm next={target} />
      </CardContent>
    </Card>
  );
}
