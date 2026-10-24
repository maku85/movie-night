"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { Field, FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createGroupSchema } from "@/lib/validation/api";
import { createGroupAction } from "./actions";

type Values = { name: string };

export function NewGroupForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await createGroupAction(values);
      if (result?.error) {
        setServerError(result.error);
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-md space-y-4">
      <FormError message={serverError} />
      <Field
        id="name"
        label="Nome del gruppo"
        error={errors.name?.message}
        hint="Lo vedono i membri. Può essere uguale a quello di un altro gruppo."
      >
        <Input
          id="name"
          autoComplete="off"
          aria-invalid={!!errors.name}
          {...form.register("name")}
        />
      </Field>
      <Button type="submit" size="lg" className="w-full sm:w-fit" pending={pending}>
        Crea il gruppo
      </Button>
    </form>
  );
}
