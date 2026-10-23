import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { PageHeader } from "@/components/layout/page-header";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember, requireSignedIn } from "@/lib/auth/guards";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profilo" };

export default async function ProfilePage() {
  const access = await requireMember();
  const { user } = await requireSignedIn();

  return (
    <>
      <PageHeader title="Profilo" />
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {access.profile.displayName}
              <Badge variant="secondary">
                {access.role === "ADMIN" ? "Amministratore" : "Membro"}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground space-y-1 text-sm">
            <p>{user.email}</p>
            <p>Gruppo: {access.groupName}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <ProfileForm displayName={access.profile.displayName} />
          </CardContent>
        </Card>
        {access.role === "ADMIN" && (
          <Link
            href="/admin"
            className={buttonVariants({ variant: "outline", className: "w-full justify-start" })}
          >
            <ShieldCheck aria-hidden />
            Amministrazione
          </Link>
        )}
        <SignOutButton />
        <section aria-labelledby="credits" className="pt-6">
          <h2 id="credits" className="mb-2 text-sm font-medium">
            Crediti
          </h2>
          <TmdbAttribution />
        </section>
      </div>
    </>
  );
}
