"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";

export function SignOutButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      pending={pending}
      onClick={() => startTransition(() => signOutAction())}
    >
      Esci
    </Button>
  );
}
