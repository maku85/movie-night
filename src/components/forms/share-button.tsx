"use client";

import { Share2 } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Opens the system share sheet; where there is none (most desktop browsers) the text and link
 * are copied instead. Closing the sheet is not an error.
 */
export async function shareOrCopy({ text, url }: { text?: string; url: string }) {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ ...(text ? { text } : {}), url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.error("Non sono riuscito a condividere.");
      }
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(text ? `${text}\n${url}` : url);
    toast.success("Copiato negli appunti");
  } catch {
    toast.error("Non riesco a copiare: seleziona il testo e copialo a mano.");
  }
}

/** `url` defaults to the address of the app, so no server setting reaches the client. */
export function ShareButton({
  text,
  url,
  label = "Condividi",
  variant = "outline",
  size = "lg",
}: {
  text?: string;
  url?: string;
  label?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await shareOrCopy({ text, url: url ?? window.location.origin });
        setBusy(false);
      }}
    >
      <Share2 aria-hidden />
      {label}
    </Button>
  );
}
