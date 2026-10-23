import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { PageHeader } from "@/components/layout/page-header";
import { TmdbAttribution } from "@/components/movies/tmdb-attribution";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { requireMember, requireSignedIn } from "@/lib/auth/guards";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profilo" };

export default async function ProfilePage() {
  const access = await requireMember();
  const { user } = await requireSignedIn();
  const isAdmin = access.role === "ADMIN";

  return (
    <>
      <PageHeader title="Profilo" />
      <div className="space-y-8">
        <section aria-label="Il tuo account" className="flex items-center gap-4">
          <MemberAvatar name={access.profile.displayName} size="lg" />
          <div className="min-w-0 space-y-1">
            <p className="text-section truncate">{access.profile.displayName}</p>
            <p className="text-muted-foreground truncate text-sm">{user.email}</p>
            <Badge variant="secondary">{isAdmin ? "Amministratore" : "Membro"}</Badge>
          </div>
        </section>

        <section aria-labelledby="name" className="space-y-3">
          <h2 id="name" className="text-section">
            Il tuo nome
          </h2>
          <ProfileForm displayName={access.profile.displayName} />
        </section>

        <section aria-labelledby="group" className="space-y-1">
          <h2 id="group" className="text-section">
            Gruppo
          </h2>
          <p className="text-muted-foreground text-sm">{access.groupName}</p>
        </section>

        {isAdmin ? (
          <section aria-labelledby="administration" className="space-y-3">
            <h2 id="administration" className="text-section">
              Amministrazione
            </h2>
            <Link
              href="/admin"
              className={buttonVariants({ variant: "outline", className: "w-full justify-start" })}
            >
              <ShieldCheck aria-hidden />
              Apri l'amministrazione
            </Link>
          </section>
        ) : null}

        <section aria-labelledby="credits" className="space-y-3">
          <h2 id="credits" className="text-section">
            Crediti
          </h2>
          <TmdbAttribution />
        </section>

        <div className="border-t pt-6">
          <SignOutButton />
        </div>
      </div>
    </>
  );
}
