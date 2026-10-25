import { Plus, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { requireGroupList, requireIdentity, requireLandingGroup } from "@/lib/auth/guards";
import { groupPath } from "@/lib/group-path";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profilo" };

export default async function ProfilePage() {
  const access = await requireLandingGroup();
  const { user } = await requireIdentity();
  const isAdmin = access.role === "ADMIN";
  const { memberships: groups } = await requireGroupList();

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
            {/* The role belongs to a group: with several, the list below says it for each. */}
            {groups.length === 1 ? (
              <Badge variant="secondary">{isAdmin ? "Amministratore" : "Membro"}</Badge>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="name" className="space-y-3">
          <h2 id="name" className="text-section">
            Il tuo nome
          </h2>
          <ProfileForm displayName={access.profile.displayName} />
          {/* Name and username belong to the person, not to a group (MG-2). */}
          <p className="text-muted-foreground text-sm">
            Il nome è lo stesso in tutti i tuoi gruppi.
          </p>
        </section>

        <section aria-labelledby="groups" className="space-y-3">
          <h2 id="groups" className="text-section">
            {groups.length > 1 ? "Gruppi" : "Gruppo"}
          </h2>
          <ul className="grid gap-1">
            {groups.map((group) => (
              <li key={group.groupId} className="flex flex-wrap items-center gap-2 text-sm">
                <Link
                  href={groupPath(group.slug)}
                  prefetch={false}
                  className="min-w-0 [overflow-wrap:anywhere] underline underline-offset-4"
                >
                  {group.groupName}
                </Link>
                <Badge variant="secondary">
                  {group.role === "ADMIN" ? "Amministratore" : "Membro"}
                </Badge>
              </li>
            ))}
          </ul>
          {groups.length > 1 || access.adminGroupCount > 0 ? (
            <div className="flex flex-wrap gap-3">
              {groups.length > 1 ? (
                <Link href="/groups" className={buttonVariants({ variant: "outline" })}>
                  Gestisci i gruppi
                </Link>
              ) : null}
              {access.adminGroupCount > 0 ? (
                <Link href="/groups/new" className={buttonVariants({ variant: "outline" })}>
                  <Plus aria-hidden />
                  Crea un gruppo
                </Link>
              ) : null}
            </div>
          ) : null}
        </section>

        {isAdmin ? (
          <section aria-labelledby="administration" className="space-y-3">
            <h2 id="administration" className="text-section">
              Amministrazione{groups.length > 1 ? ` di «${access.groupName}»` : ""}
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
