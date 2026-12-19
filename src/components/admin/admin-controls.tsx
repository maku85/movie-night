"use client";

import { Check, Copy, Share2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  Controller,
  type FieldErrors,
  type FieldValues,
  FormProvider,
  type Resolver,
  useForm,
  useFormContext,
  useWatch,
} from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { FormError } from "@/components/forms/field";
import { shareOrCopy } from "@/components/forms/share-button";
import { APP_CONTAINER } from "@/components/layout/container";
import { useGroup } from "@/components/layout/group-context";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/lib/errors";
import { isLocalDateTime, localDateTimeToDate } from "@/lib/scheduling/local-time";
import { cn } from "@/lib/utils";
import {
  cancelSchema,
  changeRoleSchema,
  chooseSchema,
  createInvitationSchema,
  drawSchema,
  postponeSchema,
  renameGroupSchema,
  settingsSchema,
  watchedSchema,
} from "@/lib/validation/api";
import { providerIdsSchema } from "@/lib/validation/catalog";
import { setFeatureSchema, themeSchema } from "@/lib/validation/features";
import { validationMessage } from "@/lib/validation/messages";

type Props = { children?: ReactNode };

function numericProviderIds(value: unknown): number[] {
  return (Array.isArray(value) ? value : value == null ? [] : [value]).map(Number);
}

/**
 * A form that sends one admin request. With `confirmText` the request waits for a confirmation
 * dialog that says what will happen; a destructive action gets a red confirm button. A success
 * shows a toast, a server error stays above the submit button.
 */
export function AdminAction({
  children,
  endpoint,
  method = "POST",
  payload = {},
  defaultValues,
  confirmText,
  success = "Fatto",
  onSuccess,
  label,
  submitText,
  variant = "default",
  stickySubmit = false,
  autoSubmit = false,
  linkNotice,
}: Props & {
  endpoint: string;
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  /**
   * Data sent with the fields, as it is now: it wins over the fields and a key that is gone is not
   * sent. It is not a field's starting value (that is `defaultValues`), so a value the page changes
   * after the form mounted is never replaced by the one it had then.
   */
  payload?: object;
  /** The fields' starting values. */
  defaultValues?: FieldValues;
  /** What the action will do; asked as a question before it is sent. */
  confirmText?: string;
  /** The toast shown when the request succeeds. */
  success?: string;
  /**
   * Runs with the parsed response before the page refreshes; the button stays busy until it
   * settles. A string it returns replaces the success toast.
   */
  onSuccess?: (result: unknown) => Promise<string | undefined>;
  label: string;
  /** Shorter text for the submit button when the card already names the action; `label` stays its accessible name. */
  submitText?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  /** Long forms: the submit button sits in a bar above the navigation and shows only after a change. */
  stickySubmit?: boolean;
  /**
   * A lone switch that saves as soon as it is moved, with no button. A refusal puts it back to the
   * last saved state, and a change made while a save is running is sent when that one is done.
   */
  autoSubmit?: boolean;
  /** Wording of the dialog that shows a link returned by the request; defaults to an invitation. */
  linkNotice?: { title: string; description: string };
}) {
  const router = useRouter();
  const { api } = useGroup();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [awaiting, setAwaiting] = useState<FieldValues | null>(null);
  const [invitationUrl, setInvitationUrl] = useState<string | null>(null);
  // The resolver checks what will be sent: the fields with the payload of this render.
  const current = useRef(payload);
  current.current = payload;
  const form = useForm<FieldValues>({
    defaultValues,
    resolver: (values, context, options) =>
      resolverFor(endpoint, method)({ ...values, ...current.current }, context, options),
  });

  const saved = useRef<FieldValues | null>(null);
  const sameAsSaved = () =>
    JSON.stringify(form.getValues()) === JSON.stringify(saved.current ?? form.getValues());

  // Children register their fields in their own effects, which run before this one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the form object is stable.
  useEffect(() => {
    if (autoSubmit) saved.current = form.getValues();
  }, [autoSubmit]);

  useEffect(() => {
    if (!autoSubmit) return;
    const subscription = form.watch(() => {
      if (!busy && !sameAsSaved()) void form.handleSubmit(submit)();
    });
    return () => subscription.unsubscribe();
  });

  // A change made while a save was running is still waiting: send it now.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a save ends.
  useEffect(() => {
    if (autoSubmit && !busy && !sameAsSaved()) void form.handleSubmit(submit)();
  }, [busy]);

  function send(values: FieldValues) {
    const body: Record<string, unknown> = { ...values, ...payload };
    if (endpoint === "/admin/providers") body.providerIds = numericProviderIds(body.providerIds);
    startTransition(async () => {
      try {
        const response = await fetch(api(endpoint), {
          method,
          headers: { "content-type": "application/json" },
          ...(method === "DELETE" && Object.keys(body).length === 0
            ? {}
            : { body: JSON.stringify(body) }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(apiErrorMessage(result));
        if (typeof result.url === "string") {
          setInvitationUrl(result.url);
        } else {
          const notice = await onSuccess?.(result);
          if (notice) {
            toast.info(notice);
          } else {
            toast.success(success);
          }
        }
        if (stickySubmit) form.reset(values);
        if (autoSubmit) saved.current = values;
        router.refresh();
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Operazione non riuscita.");
        if (autoSubmit && saved.current) form.reset(saved.current);
      }
    });
  }

  function submit(values: FieldValues) {
    setError("");
    if (confirmText) {
      setAwaiting(values);
      return;
    }
    send(values);
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="space-y-3" noValidate>
        {children}
        {Object.entries(form.formState.errors).map(([field, fieldError]) => (
          <FormError
            key={field}
            message={String(fieldError?.message ?? "Controlla i dati inseriti.")}
          />
        ))}
        <FormError message={error || null} />
        {stickySubmit ? (
          form.formState.isDirty || busy ? (
            <div className="border-border bg-card/95 fixed inset-x-0 bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] z-30 border-t p-3 backdrop-blur lg:bottom-0">
              <div className={cn(APP_CONTAINER, "flex")}>
                <Button
                  pending={busy}
                  type="submit"
                  variant={variant}
                  aria-label={submitText ? label : undefined}
                  className="w-full sm:w-auto"
                >
                  {submitText ?? label}
                </Button>
              </div>
            </div>
          ) : null
        ) : autoSubmit ? null : (
          <Button
            pending={busy}
            type="submit"
            variant={variant}
            aria-label={submitText ? label : undefined}
            className="w-full sm:w-auto"
          >
            {submitText ?? label}
          </Button>
        )}
      </form>
      <AlertDialog open={awaiting !== null} onOpenChange={(open) => !open && setAwaiting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{label}?</AlertDialogTitle>
            <AlertDialogDescription>{confirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Indietro</AlertDialogCancel>
            <AlertDialogAction
              variant={variant === "destructive" ? "destructive" : "default"}
              onClick={() => {
                const values = awaiting;
                setAwaiting(null);
                if (values) send(values);
              }}
            >
              {label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <InvitationLinkDialog
        url={invitationUrl}
        notice={linkNotice}
        onClose={() => setInvitationUrl(null)}
      />
    </FormProvider>
  );
}

/** The invitation link is shown once, so it is easy to copy; it only lives in this component. */
function InvitationLinkDialog({
  url,
  notice = {
    title: "Invito creato",
    description:
      "Il link viene mostrato una sola volta: copialo e mandalo alla persona che inviti.",
  },
  onClose,
}: {
  url: string | null;
  notice?: { title: string; description: string };
  onClose: () => void;
}) {
  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiato");
    } catch {
      toast.error("Non riesco a copiare: seleziona il link e copialo a mano.");
    }
  }
  return (
    <AlertDialog open={url !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{notice.title}</AlertDialogTitle>
          <AlertDialogDescription>{notice.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-1.5">
          <label htmlFor="invitation-link" className="text-sm font-medium">
            Link
          </label>
          <Input
            id="invitation-link"
            readOnly
            value={url ?? ""}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Chiudi</AlertDialogCancel>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (url) void shareOrCopy({ url });
            }}
          >
            <Share2 aria-hidden />
            Condividi
          </Button>
          <AlertDialogAction onClick={copy}>
            <Copy aria-hidden />
            Copia il link
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function resolverFor(endpoint: string, method: string): Resolver<FieldValues> {
  let schema: z.ZodType = z.object({});
  if (endpoint === "/admin/settings") schema = settingsSchema;
  else if (endpoint === "/admin/providers") schema = providerIdsSchema;
  else if (endpoint === "/admin/invitations") schema = createInvitationSchema;
  else if (endpoint === "/admin/group") schema = renameGroupSchema;
  else if (endpoint.startsWith("/admin/features/")) schema = setFeatureSchema;
  else if (endpoint === "/admin/theme" && method === "PUT") schema = themeSchema;
  else if (endpoint.includes("/members/") && method === "PATCH") schema = changeRoleSchema;
  else if (endpoint.endsWith("/draw")) schema = drawSchema;
  else if (endpoint.endsWith("/choose")) schema = chooseSchema;
  else if (endpoint.endsWith("/postpone")) schema = postponeSchema;
  else if (endpoint.endsWith("/watched")) schema = watchedSchema;
  else if (endpoint.endsWith("/cancel")) schema = cancelSchema;
  const resolver: Resolver<FieldValues> = async (values) => {
    const normalized =
      endpoint === "/admin/providers"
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
  hint,
  timeZone,
}: {
  name: string;
  label: string;
  type?: string;
  /** The group's IANA time zone: required for `datetime-local`, whose value has none. */
  timeZone?: string;
  defaultValue?: string | number;
  required?: boolean;
  hint?: string;
}) {
  const { register } = useFormContext<FieldValues>();
  const hintId = useId();
  // Two forms on a page can have a field with the same name (the reason to postpone or cancel).
  const id = useId();
  if (type === "datetime-local" && !timeZone) {
    throw new Error("AdminInput: a datetime-local field needs the group's timeZone");
  }
  const registration =
    type === "number"
      ? register(name, { valueAsNumber: true })
      : type === "datetime-local"
        ? register(name, {
            setValueAs: (value: string) =>
              value && isLocalDateTime(value)
                ? localDateTimeToDate(value, timeZone as string).toISOString()
                : value || undefined,
          })
        : name === "screeningTime"
          ? register(name, { setValueAs: (value: string) => value || null })
          : register(name);
  return (
    <label htmlFor={id} className="grid gap-1.5 text-sm">
      {label}
      <Input
        id={id}
        type={type}
        defaultValue={defaultValue}
        required={required}
        aria-describedby={hint ? hintId : undefined}
        {...registration}
      />
      {hint ? (
        <span id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </span>
      ) : null}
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
  const id = useId();
  return (
    <label htmlFor={id} className="grid gap-1.5 text-sm">
      {label}
      <Textarea id={id} {...register(name)} required={required} maxLength={500} />
    </label>
  );
}

/** A selectable tile with the service logo. A real checkbox sits under it, so keyboards and screen readers work as usual. */
export function AdminCheckbox({
  name,
  value,
  logoUrl,
  children,
}: {
  name: string;
  value: number;
  logoUrl?: string | null;
  children: ReactNode;
}) {
  const { control, setValue } = useFormContext<FieldValues>();
  const selected = useWatch({ control, name });
  const selectedIds = Array.isArray(selected) ? selected.map(Number) : [];
  const checked = selectedIds.includes(value);
  return (
    <label
      className={cn(
        "has-focus-visible:ring-ring relative flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border p-2 text-sm transition-colors has-focus-visible:ring-2",
        checked ? "border-primary bg-primary/10" : "hover:bg-muted",
      )}
    >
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
        className="peer sr-only"
      />
      {logoUrl ? (
        <Image
          src={logoUrl}
          alt=""
          width={40}
          height={40}
          unoptimized
          className="size-10 shrink-0 rounded-lg"
        />
      ) : (
        <span aria-hidden className="bg-secondary size-10 shrink-0 rounded-lg" />
      )}
      <span className="min-w-0 flex-1 leading-tight">{children}</span>
      <Check
        aria-hidden
        className={cn("text-primary mr-1 size-5 shrink-0", checked ? "opacity-100" : "opacity-0")}
      />
    </label>
  );
}

/** A yes/no setting. The label is the switch's accessible name; `hint` explains what "on" does. */
export function AdminSwitch({
  name,
  label,
  hint,
  defaultChecked,
  disabled = false,
}: {
  name: string;
  label: string;
  hint?: string;
  defaultChecked: boolean;
  disabled?: boolean;
}) {
  const { control } = useFormContext<FieldValues>();
  // Several switches can share a field name on one page, so the ids cannot come from it.
  const uid = useId();
  return (
    <Controller
      control={control}
      name={name}
      defaultValue={defaultChecked}
      render={({ field }) => (
        <div className="flex items-center justify-between gap-4">
          <div className="grid min-w-0 gap-0.5 text-sm">
            <span id={`${uid}-label`} className="font-medium">
              {label}
            </span>
            {hint ? (
              <span id={`${uid}-hint`} className="text-muted-foreground">
                {hint}
              </span>
            ) : null}
          </div>
          <Switch
            checked={Boolean(field.value)}
            onCheckedChange={field.onChange}
            onBlur={field.onBlur}
            disabled={disabled}
            aria-labelledby={`${uid}-label`}
            aria-describedby={hint ? `${uid}-hint` : undefined}
          />
        </div>
      )}
    />
  );
}

/** A few numeric options as a segmented control. Real radio buttons sit under it, so keyboards and screen readers work as usual. */
export function AdminSegmented({
  name,
  label,
  options,
  defaultValue,
}: {
  name: string;
  label: string;
  options: [number, string][];
  defaultValue: number;
}) {
  const { control } = useFormContext<FieldValues>();
  return (
    <Controller
      control={control}
      name={name}
      defaultValue={defaultValue}
      render={({ field }) => (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm">{label}</legend>
          <div className="bg-secondary flex rounded-xl p-1">
            {options.map(([value, text]) => {
              const checked = field.value === value;
              return (
                <label
                  key={value}
                  className={cn(
                    "has-focus-visible:ring-ring flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-lg px-2 text-sm font-medium transition-colors has-focus-visible:ring-2",
                    checked
                      ? "bg-primary text-primary-foreground shadow-raised"
                      : "text-secondary-foreground hover:bg-background/40",
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    value={value}
                    checked={checked}
                    onChange={() => field.onChange(value)}
                    onBlur={field.onBlur}
                    className="sr-only"
                  />
                  {text}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    />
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
    name === "screeningDayOfWeek"
      ? register(name, {
          setValueAs: (value: string) => (value === "none" ? null : Number(value)),
        })
      : name === "screeningTime"
        ? register(name, { setValueAs: (value: string) => value || null })
        : register(name);
  return (
    <label htmlFor={`admin-${name}`} className="grid gap-1.5 text-sm">
      {label}
      <NativeSelect id={`admin-${name}`} defaultValue={defaultValue} {...registration}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
