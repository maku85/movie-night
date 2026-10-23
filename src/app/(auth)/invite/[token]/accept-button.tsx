"use client";

import { useState, useTransition } from "react";
import { FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { acceptInviteAction } from "./actions";

export function AcceptButton({ token, label }: { token: string; label: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-3">
      <FormError message={error} />
      <Button
        type="button"
        size="lg"
        className="w-full"
        pending={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await acceptInviteAction(token);
            if (result?.error) {
              setError(result.error);
            }
          })
        }
      >
        {label}
      </Button>
    </div>
  );
}
