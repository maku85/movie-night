"use client";

import { useRouter } from "next/navigation";
import { type ComponentProps, type ReactNode, useState, useTransition } from "react";
import {
  type FieldErrors,
  type FieldValues,
  FormProvider,
  type Resolver,
  useForm,
  useFormContext,
  useWatch,
} from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/lib/errors";
import { isLocalDateTime, localDateTimeToDate } from "@/lib/scheduling/local-time";
import {
  cancelSchema,
  changeRoleSchema,
  chooseSchema,
  createInvitationSchema,
  drawSchema,
  postponeSchema,
  settingsSchema,
  watchedSchema,
} from "@/lib/validation/api";
import { providerIdsSchema } from "@/lib/validation/catalog";
import { validationMessage } from "@/lib/validation/messages";

type Props = { children?: ReactNode };

function numericProviderIds(value: unknown): number[] {
  return (Array.isArray(value) ? value : value == null ? [] : [value]).map(Number);
}

export function AdminAction({
  children,
  endpoint,
  method = "POST",
  payload = {},
  confirmText,
  label,
  variant = "default",
}: Props & {
  endpoint: string;
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  payload?: object;
  confirmText?: string;
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");
  const form = useForm<FieldValues>({
    defaultValues: payload as FieldValues,
    resolver: resolverFor(endpoint, method),
  });
  async function submit(values: FieldValues) {
    setError("");
    if (confirmText && !window.confirm(confirmText)) return;
    const body: Record<string, unknown> = { ...payload, ...values };
    if (endpoint === "/api/admin/providers")
      body.providerIds = numericProviderIds(body.providerIds);
    startTransition(async () => {
      try {
        const response = await fetch(endpoint, {
          method,
          headers: { "content-type": "application/json" },
          ...(method === "DELETE" && Object.keys(body).length === 0
            ? {}
            : { body: JSON.stringify(body) }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(apiErrorMessage(result));
        if (result.url) {
          try {
            await navigator.clipboard.writeText(result.url);
            window.alert("Invito creato e link copiato negli appunti.");
          } catch {
            window.prompt("Invito creato. Copia il link:", result.url);
          }
        }
        router.refresh();
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Operazione non riuscita.");
      }
    });
  }
  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="space-y-3" noValidate>
        {children}
        <Button pending={busy} type="submit" variant={variant}>
          {label}
        </Button>
        {Object.entries(form.formState.errors).map(([field, fieldError]) => (
          <p key={field} role="alert" className="text-destructive text-sm">
            {String(fieldError?.message ?? "Controlla i dati inseriti.")}
          </p>
        ))}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
      </form>
    </FormProvider>
  );
}

function resolverFor(endpoint: string, method: string): Resolver<FieldValues> {
  let schema: z.ZodType = z.object({});
  if (endpoint === "/api/admin/settings") schema = settingsSchema;
  else if (endpoint === "/api/admin/providers") schema = providerIdsSchema;
  else if (endpoint === "/api/admin/invitations") schema = createInvitationSchema;
  else if (endpoint.includes("/members/") && method === "PATCH") schema = changeRoleSchema;
  else if (endpoint.endsWith("/draw")) schema = drawSchema;
  else if (endpoint.endsWith("/choose")) schema = chooseSchema;
  else if (endpoint.endsWith("/postpone")) schema = postponeSchema;
  else if (endpoint.endsWith("/watched")) schema = watchedSchema;
  else if (endpoint.endsWith("/cancel")) schema = cancelSchema;
  const resolver: Resolver<FieldValues> = async (values) => {
    const normalized =
      endpoint === "/api/admin/providers"
        ? { ...values, providerIds: numericProviderIds(values.providerIds) }
        : values;
    const parsed = schema.safeParse(normalized);
    if (parsed.success) return { values, errors: {} };
    const errors: FieldErrors<FieldValues> = {};
    for (const issue of parsed.error.issues) {
      const name = issue.path.map(String).join(".");
      if (name) errors[name] = { type: "zod", message: validationMessage(issue) };
    }
    return { values: {}, errors };
  };
  return resolver;
}

export function AdminInput({
  name,
  label,
  type = "text",
  defaultValue,
  required = false,
}: {
  name: string;
  label: string;
  type?: string;
  defaultValue?: string | number;
  required?: boolean;
}) {
  const { register } = useFormContext<FieldValues>();
  const registration =
    type === "number"
      ? register(name, { valueAsNumber: true })
      : type === "datetime-local"
        ? register(name, {
            setValueAs: (value: string) =>
              value && isLocalDateTime(value)
                ? localDateTimeToDate(value, "Europe/Rome").toISOString()
                : value || undefined,
          })
        : name === "screeningTime"
          ? register(name, { setValueAs: (value: string) => value || null })
          : register(name);
  return (
    <label htmlFor={`admin-${name}`} className="grid gap-1.5 text-sm">
      {label}
      <Input
        id={`admin-${name}`}
        type={type}
        defaultValue={defaultValue}
        required={required}
        {...registration}
      />
    </label>
  );
}

export function AdminTextarea({
  name,
  label,
  required = false,
}: {
  name: string;
  label: string;
  required?: boolean;
}) {
  const { register } = useFormContext<FieldValues>();
  return (
    <label htmlFor={`admin-${name}`} className="grid gap-1.5 text-sm">
      {label}
      <Textarea id={`admin-${name}`} {...register(name)} required={required} maxLength={500} />
    </label>
  );
}

export function AdminCheckbox({
  name,
  value,
  children,
}: {
  name: string;
  value: number;
  children: ReactNode;
}) {
  const { control, setValue } = useFormContext<FieldValues>();
  const selected = useWatch({ control, name });
  const selectedIds = Array.isArray(selected) ? selected.map(Number) : [];
  const checked = selectedIds.includes(value);
  return (
    <label className="flex items-center gap-3 rounded-lg border p-3">
      <input
        type="checkbox"
        value={value}
        checked={checked}
        onChange={(event) => {
          const next = event.target.checked
            ? [...selectedIds, value]
            : selectedIds.filter((id) => id !== value);
          setValue(name, next, { shouldDirty: true, shouldValidate: true });
        }}
        className="accent-primary size-4"
      />
      <span>{children}</span>
    </label>
  );
}

export function AdminSelect({
  name,
  label,
  options,
  defaultValue,
}: {
  name: string;
  label: string;
  options: [string, string][];
  defaultValue: string;
}) {
  const { register } = useFormContext<FieldValues>();
  const registration =
    name === "includeRentals"
      ? register(name, { setValueAs: (value: string) => value === "true" })
      : name === "screeningDayOfWeek"
        ? register(name, {
            setValueAs: (value: string) => (value === "none" ? null : Number(value)),
          })
        : name === "screeningTime"
          ? register(name, { setValueAs: (value: string) => value || null })
          : register(name);
  return (
    <label htmlFor={`admin-${name}`} className="grid gap-1.5 text-sm">
      {label}
      <select
        id={`admin-${name}`}
        defaultValue={defaultValue}
        className="border-input bg-background h-10 rounded-md border px-3"
        {...registration}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
