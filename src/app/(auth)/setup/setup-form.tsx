"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { Field, FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type SetupFormInput, setupFormSchema } from "@/lib/validation/bootstrap";
import { setupAction } from "./actions";

export function SetupForm({ defaultName }: { defaultName: string }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<SetupFormInput>({
    resolver: zodResolver(setupFormSchema),
    defaultValues: { groupName: "", displayName: defaultName, secret: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await setupAction(values);
      if (result?.error) {
        setServerError(result.error);
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormError message={serverError} />
      <Field id="groupName" label="Nome del gruppo" error={errors.groupName?.message}>
        <Input id="groupName" aria-invalid={!!errors.groupName} {...form.register("groupName")} />
      </Field>
      <Field id="displayName" label="Il tuo nome" error={errors.displayName?.message}>
        <Input
          id="displayName"
          aria-invalid={!!errors.displayName}
          {...form.register("displayName")}
        />
      </Field>
      <Field
        id="secret"
        label="Codice di configurazione"
        error={errors.secret?.message}
        hint="È il valore di BOOTSTRAP_SECRET nella configurazione dell'app."
      >
        <Input
          id="secret"
          type="password"
          autoComplete="off"
          aria-invalid={!!errors.secret}
          {...form.register("secret")}
        />
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Creazione in corso…" : "Crea il gruppo"}
      </Button>
    </form>
  );
}
