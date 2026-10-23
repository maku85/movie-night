"use client";

import { ExternalLink, Play } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const EMBED_PARAMS = "autoplay=1&rel=0&playsinline=1";

/**
 * Plays the trailer in a dialog. Nothing is requested from YouTube until the button is pressed
 * (the dialog does not mount its content before), and the player is the cookie-less one. Some
 * videos cannot be embedded, so the way out to YouTube is always under the player.
 */
export function TrailerButton({ trailerKey, title }: { trailerKey: string; title: string }) {
  const key = encodeURIComponent(trailerKey);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" className="sm:w-auto" />}>
        <Play aria-hidden />
        Guarda il trailer
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Trailer di {title}</DialogTitle>
          <DialogDescription className="sr-only">
            Il video è di YouTube e parte da solo. Chiudi la finestra per fermarlo.
          </DialogDescription>
        </DialogHeader>
        <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${key}?${EMBED_PARAMS}`}
            title={`Trailer di ${title}`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="size-full border-0"
          />
        </div>
        <a
          href={`https://www.youtube.com/watch?v=${key}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "ghost", className: "justify-self-start" })}
        >
          <ExternalLink aria-hidden />
          Non parte? Guardalo su YouTube
          <span className="sr-only"> (si apre in una nuova scheda)</span>
        </a>
      </DialogContent>
    </Dialog>
  );
}
