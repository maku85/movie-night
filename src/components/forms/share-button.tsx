"use client";

import { MessageCircle, Share2 } from "lucide-react";
import { type ComponentProps, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { whatsappShareUrl } from "@/lib/share";

/**
 * The poster as a file, read from our own origin (TMDB's CDN allows no cross-origin reads).
 * Null for anything that goes wrong: the share then goes ahead without the image.
 */
async function fetchPoster(posterUrl: string): Promise<File | null> {
  try {
    const response = await fetch(posterUrl, { credentials: "same-origin" });
    if (!response.ok) {
      return null;
    }
    const blob = await response.blob();
    return blob.type.startsWith("image/")
      ? new File([blob], "locandina.jpg", { type: blob.type })
      : null;
  } catch {
    return null;
  }
}

/**
 * Opens the system share sheet; where there is none (most desktop browsers) the text and link
 * are copied instead. With `posterUrl` the poster goes along as a file when the browser can share
 * files, and is simply left out otherwise. Closing the sheet is not an error.
 */
export async function shareOrCopy({
  text,
  url,
  posterUrl,
}: {
  text?: string;
  url: string;
  posterUrl?: string;
}) {
  if (typeof navigator.share === "function") {
    const poster = posterUrl ? await fetchPoster(posterUrl) : null;
    try {
      if (poster && navigator.canShare?.({ files: [poster] })) {
        // Apps that take a file usually drop `url`, so the link travels inside the text.
        await navigator.share({ files: [poster], text: text ? `${text}\n${url}` : url });
      } else {
        await navigator.share({ ...(text ? { text } : {}), url });
      }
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

/**
 * `url` defaults to the address of the app plus `path`, so no server setting reaches the client.
 * Pass the page of the group (`groupPath(slug)`): the bare address of the app opens the group the
 * *reader* used last, which may not be the one the message is about.
 */
export function ShareButton({
  text,
  url,
  path,
  posterUrl,
  label = "Condividi",
  variant = "outline",
  size = "lg",
}: {
  text?: string;
  url?: string;
  path?: string;
  /** Same-origin address of an image to attach to the share. */
  posterUrl?: string;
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
        await shareOrCopy({
          text,
          url: url ?? `${window.location.origin}${path ?? ""}`,
          posterUrl,
        });
        setBusy(false);
      }}
    >
      <Share2 aria-hidden />
      {label}
    </Button>
  );
}

/** A plain link to WhatsApp with the message ready: works on desktop too, where there is no share sheet. */
export function WhatsAppLink({ text, url, path }: { text: string; url?: string; path?: string }) {
  const [href, setHref] = useState<string | null>(null);
  // The app address is only known in the browser (see ShareButton).
  useEffect(
    () => setHref(whatsappShareUrl(text, url ?? `${window.location.origin}${path ?? ""}`)),
    [text, url, path],
  );
  return (
    <a
      href={href ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      aria-disabled={href ? undefined : true}
      className={buttonVariants({ variant: "outline", size: "lg" })}
    >
      <MessageCircle aria-hidden />
      Invia su WhatsApp
    </a>
  );
}
