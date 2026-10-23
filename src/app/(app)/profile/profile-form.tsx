"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Field, FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { profileUpdateSchema } from "@/lib/validation/api";
import { updateDisplayNameAction } from "./actions";

type Values = z.infer<typeof profileUpdateSchema>;

export function ProfileForm({ displayName }: { displayName: string }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: { displayName },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await updateDisplayNameAction(values);
      if (result?.error) {
        setServerError(result.error);
        return;
      }
      setSaved(true);
      router.refresh();
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormError message={serverError} />
      <Field id="displayName" label="Nome visibile agli altri" error={errors.displayName?.message}>
        <Input
          id="displayName"
          aria-invalid={!!errors.displayName}
          {...form.register("displayName")}
        />
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvataggio…" : "Salva"}
        </Button>
        {saved ? (
          <span role="status" className="text-muted-foreground text-sm">
            Salvato.
          </span>
        ) : null}
      </div>
    </form>
  );
}
