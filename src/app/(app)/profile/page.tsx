import { Plus, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { requireIdentity, requireLandingGroup } from "@/lib/auth/guards";
import { groupPath } from "@/lib/group-path";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profilo" };

export default async function ProfilePage() {
  const access = await requireLandingGroup();
  const { user } = await requireIdentity();
  const isAdmin = access.role === "ADMIN";

  return (
    <>
      <PageHeader title="Profilo" />
      <div className="space-y-8">
        <section aria-label="Il tuo account" className="flex items-center gap-4">
          <MemberAvatar name={access.profile.displayName} size="lg" />
          <div className="min-w-0 space-y-1">
            <p className="text-section truncate">{access.profile.displayName}</p>
            <p className="text-muted-foreground truncate text-sm">
              {access.profile.username ? `@${access.profile.username}` : user.email}
            </p>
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

        {access.groupCount > 1 || access.adminGroupCount > 0 ? (
          <section aria-labelledby="groups" className="space-y-3">
            <h2 id="groups" className="text-section">
              Gruppi
            </h2>
            <div className="flex flex-wrap gap-3">
              {access.groupCount > 1 ? (
                <Link href="/groups" className={buttonVariants({ variant: "outline" })}>
                  I tuoi gruppi
                </Link>
              ) : null}
              {access.adminGroupCount > 0 ? (
                <Link href="/groups/new" className={buttonVariants({ variant: "outline" })}>
                  <Plus aria-hidden />
                  Crea un gruppo
                </Link>
              ) : null}
            </div>
          </section>
        ) : null}

        {isAdmin ? (
          <section aria-labelledby="administration" className="space-y-3">
            <h2 id="administration" className="text-section">
              Amministrazione
            </h2>
            <Link
              href={groupPath(access.slug, "/admin")}
              className={buttonVariants({ variant: "outline", className: "w-full justify-start" })}
            >
              <ShieldCheck aria-hidden />
              Apri l'amministrazione
            </Link>
          </section>
        ) : null}

        <div className="border-t pt-6">
          <SignOutButton />
        </div>
      </div>
    </>
  );
}
