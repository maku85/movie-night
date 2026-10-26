import { ChevronRight, History, Plus, ShieldCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { InstallApp } from "@/components/layout/install-app";
import { PageHeader } from "@/components/layout/page-header";
import { ListStats } from "@/components/movies/list-stats";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { actorOf, requireGroupList, requireIdentity, requireLandingGroup } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { groupPath } from "@/lib/group-path";
import { getMyListStats } from "@/services/stats-service";
import { AvatarForm } from "./avatar-form";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profilo" };

const CARD = "bg-card space-y-3 rounded-xl border p-5";

export default async function ProfilePage() {
  const access = await requireLandingGroup();
  const { user } = await requireIdentity();
  const isAdmin = access.role === "ADMIN";
  const { memberships: groups } = await requireGroupList();
  const list = await getMyListStats(getDb(), actorOf(access));

  return (
    <>
      <PageHeader title="Profilo" />
      <div className="space-y-4">
        <section
          aria-label="Il tuo account"
          className={`${CARD} flex items-center gap-4 space-y-0`}
        >
          <MemberAvatar
            name={access.profile.displayName}
            color={access.profile.avatarColor}
            creature={access.profile.avatarCreature}
            size="lg"
          />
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

        <section aria-labelledby="name" className={CARD}>
          <h2 id="name" className="text-section">
            Il tuo nome
          </h2>
          <ProfileForm displayName={access.profile.displayName} />
          {/* Name and username belong to the person, not to a group (MG-2). */}
          <p className="text-muted-foreground text-sm">
            Il nome è lo stesso in tutti i tuoi gruppi.
          </p>
        </section>

        <section aria-labelledby="avatar" className={CARD}>
          <h2 id="avatar" className="text-section">
            Il tuo avatar
          </h2>
          <AvatarForm
            name={access.profile.displayName}
            color={access.profile.avatarColor}
            creature={access.profile.avatarCreature}
          />
        </section>

        <section aria-labelledby="list" className={CARD}>
          <h2 id="list" className="text-section">
            La tua lista{groups.length > 1 ? ` in «${access.groupName}»` : ""}
          </h2>
          <ListStats stats={list} own />
        </section>

        <section aria-labelledby="groups" className={CARD}>
          <h2 id="groups" className="text-section">
            {groups.length > 1 ? "Gruppi" : "Gruppo"}
          </h2>
          <ul className="divide-y">
            {groups.map((group) => (
              <li
                key={group.groupId}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
              >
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
          <div className="flex flex-wrap gap-3">
            <Link
              href={groupPath(access.slug, "/members")}
              prefetch={false}
              className={buttonVariants({ variant: "outline" })}
            >
              <Users aria-hidden />
              Membri del gruppo
            </Link>
            <Link
              href={groupPath(access.slug, "/history")}
              prefetch={false}
              className={buttonVariants({ variant: "outline" })}
            >
              <History aria-hidden />
              Storico delle serate
            </Link>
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
        </section>

        {isAdmin ? (
          <section aria-labelledby="administration" className={CARD}>
            <h2 id="administration" className="text-section">
              Amministrazione{groups.length > 1 ? ` di «${access.groupName}»` : ""}
            </h2>
            <Link
              href={groupPath(access.slug, "/admin")}
              className={buttonVariants({
                variant: "outline",
                className: "w-full justify-start",
              })}
            >
              <ShieldCheck aria-hidden />
              Apri l'amministrazione
              <ChevronRight aria-hidden className="text-muted-foreground ml-auto" />
            </Link>
          </section>
        ) : null}

        <InstallApp />

        <div className="pt-2">
          <SignOutButton />
        </div>
      </div>
    </>
  );
}
