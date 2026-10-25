"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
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
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: { displayName },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null);
    startTransition(async () => {
      const result = await updateDisplayNameAction(values);
      if (result?.error) {
        setServerError(result.error);
        return;
      }
      form.reset(values);
      toast.success("Nome salvato");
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
      <Button
        type="submit"
        pending={pending}
        disabled={!form.formState.isDirty}
        className="w-full sm:w-auto"
      >
        Salva
      </Button>
    </form>
  );
}
