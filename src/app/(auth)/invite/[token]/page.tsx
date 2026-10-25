import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/forms/sign-out-button";
import { AuthCardTitle } from "@/components/layout/auth-card-title";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { getCurrentIdentity } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { DomainError, userMessage } from "@/lib/errors";
import { groupPath } from "@/lib/group-path";
import { resolveMembership } from "@/services/access-service";
import { invitationGroupSlug, previewInvitation } from "@/services/invitation-service";
import { consumeRateLimit } from "@/services/rate-limit-service";
import { AcceptButton } from "./accept-button";

export const metadata: Metadata = { title: "Invito" };

// Same shape as generateToken(): anything else cannot match, so skip the database.
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

async function checkInvitation(token: string) {
  if (!TOKEN_SHAPE.test(token)) {
    return {
      preview: null,
      error: userMessage(new DomainError("INVITATION_INVALID", "Invitation not found")),
      invitationProblem: true,
    };
  }
  const db = getDb();
  const forwarded = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  try {
    await consumeRateLimit(db, {
      key: `invitation-preview:${forwarded ?? "unknown"}`,
      limit: 30,
      windowSeconds: 60,
    });
    return { preview: await previewInvitation(db, token), error: null, invitationProblem: false };
  } catch (error) {
    const invitationProblem = error instanceof DomainError && error.code.startsWith("INVITATION_");
    return { preview: null, error: userMessage(error), invitationProblem };
  }
}

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const { preview, error, invitationProblem } = await checkInvitation(token);

  if (!preview) {
    // A member who reopens a link that has been used (their own, usually) belongs in the group.
    if (invitationProblem && TOKEN_SHAPE.test(token)) {
      const current = await getCurrentIdentity();
      const slug = current ? await invitationGroupSlug(getDb(), token) : null;
      if (current && slug && (await resolveMembership(getDb(), current.profile.id, slug))) {
        redirect(groupPath(slug));
      }
    }
    return (
      <Card>
        <CardHeader>
          <AuthCardTitle>
            {invitationProblem
              ? "Invito non utilizzabile"
              : "Non è stato possibile aprire l'invito"}
          </AuthCardTitle>
          <CardDescription>
            {error}
            {invitationProblem ? " Chiedi a un amministratore di inviartene uno nuovo." : null}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const current = await getCurrentIdentity();
  if (current && (await resolveMembership(getDb(), current.profile.id, preview.slug))) {
    redirect(groupPath(preview.slug));
  }

  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <Card>
      <CardHeader>
        <AuthCardTitle>
          {preview.recovery ? "Recupera il tuo accesso" : "Sei stato invitato"}
        </AuthCardTitle>
        <CardDescription>
          {preview.recovery
            ? `Un amministratore ha preparato questo link per farti rientrare nel gruppo «${preview.groupName}» come ${preview.recovery.displayName}. Le tue proposte restano com'erano; la vecchia password non darà più accesso.`
            : `Ti hanno invitato a unirti al gruppo «${preview.groupName}».`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {current ? (
          <div className="space-y-4">
            <AcceptButton
              token={token}
              label={preview.recovery ? "Recupera l'accesso" : "Unisciti al gruppo"}
            />
            <p className="text-muted-foreground text-sm">
              Hai effettuato l'accesso come {current.profile.username ?? current.user.email}. Non
              sei tu?
            </p>
            <SignOutButton />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-muted-foreground text-sm">
              {preview.recovery
                ? "Crea un nuovo account (o accedi con uno nuovo) per continuare."
                : "Accedi o crea un account per continuare."}
            </p>
            <div className="flex gap-3">
              <Link
                href={`/login?next=${next}`}
                className={buttonVariants({ size: "lg", className: "flex-1" })}
              >
                Accedi
              </Link>
              <Link
                href={`/register?next=${next}`}
                className={buttonVariants({ variant: "outline", size: "lg", className: "flex-1" })}
              >
                Registrati
              </Link>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
