"use client";

import { LogOut } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";

export function SignOutButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      pending={pending}
      onClick={() => startTransition(() => signOutAction())}
    >
      <LogOut aria-hidden />
      Esci
    </Button>
  );
}
