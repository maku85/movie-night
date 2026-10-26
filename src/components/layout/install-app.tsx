"use client";

import { Download, Share, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  canPromptInstall,
  isInstalled,
  isIos,
  promptInstall,
  subscribeInstallPrompt,
} from "@/lib/pwa-install";

type Environment = "pending" | "installed" | "ios" | "other";

const DISMISSED_KEY = "mn_install_dismissed";

/**
 * What the install button does here. Chromium browsers open their own install dialog; where the
 * browser offers none (Safari on iPhone and iPad, Firefox, or before Chrome is ready) it opens the
 * steps for that browser instead. Decided after the page loads, because the browser decides what
 * applies.
 */
function useInstall() {
  const [environment, setEnvironment] = useState<Environment>("pending");
  const canPrompt = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall, () => false);
  const [pending, setPending] = useState(false);
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    setEnvironment(isInstalled() ? "installed" : isIos() ? "ios" : "other");
  }, []);

  async function install() {
    if (!canPrompt) {
      setSteps(true);
      return;
    }
    setPending(true);
    try {
      if (await promptInstall()) {
        toast.success("App installata");
      }
    } finally {
      setPending(false);
    }
  }

  return {
    /** Not yet installed, and the browser has said what applies. */
    offered: environment === "ios" || environment === "other",
    ios: environment === "ios",
    canPrompt,
    pending,
    install,
    steps,
    setSteps,
  };
}

function InstallSteps({
  open,
  onOpenChange,
  ios,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ios: boolean;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Installa l’app</AlertDialogTitle>
          <AlertDialogDescription>
            {ios ? (
              <>
                Tocca <Share aria-hidden className="mx-0.5 inline size-4 align-text-bottom" />
                <strong> Condividi</strong> in Safari, poi{" "}
                <strong>Aggiungi alla schermata Home</strong>.
              </>
            ) : (
              <>
                Questo browser non permette di installarla con un tocco. Dal suo menu scegli{" "}
                <strong>Installa app</strong> o <strong>Aggiungi alla schermata Home</strong>.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Ho capito</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A button that puts the app on the home screen. Nothing is shown once the app is installed. */
export function InstallApp() {
  const { offered, ios, pending, install, steps, setSteps } = useInstall();
  if (!offered) {
    return null;
  }
  return (
    <section aria-labelledby="install" className="bg-card space-y-3 rounded-xl border p-5">
      <h2 id="install" className="text-section">
        Installa l’app
      </h2>
      <p className="text-muted-foreground text-sm">
        Aggiungila alla schermata Home: si apre a schermo intero, come un’app.
      </p>
      <Button type="button" onClick={install} pending={pending} className="w-full sm:w-auto">
        <Download aria-hidden />
        Installa l’app
      </Button>
      <InstallSteps open={steps} onOpenChange={setSteps} ios={ios} />
    </section>
  );
}

function wasDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function remember() {
  try {
    localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Private mode or blocked storage: the strip simply comes back next time.
  }
}

/**
 * A small, closable strip for the Home. It only appears where installing can actually be done with
 * a tap (the browser's dialog) or with a short explanation (iPhone, iPad); closing it is remembered
 * on this device. The profile keeps the full button either way.
 */
export function InstallBanner() {
  const { offered, ios, canPrompt, pending, install, steps, setSteps } = useInstall();
  // Hidden until the stored choice has been read, so a closed strip never flashes.
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => setDismissed(wasDismissed()), []);

  if (!offered || dismissed || !(canPrompt || ios)) {
    return null;
  }
  return (
    <section
      aria-label="Installa l’app"
      className="bg-card mb-5 flex max-w-3xl items-center gap-2 rounded-xl border py-1 pr-1 pl-4"
    >
      <p className="text-muted-foreground min-w-0 flex-1 text-sm">
        Installa l’app per aprirla a schermo intero.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={install} pending={pending}>
        <Download aria-hidden />
        Installa
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Chiudi"
        onClick={() => {
          remember();
          setDismissed(true);
        }}
      >
        <X aria-hidden />
      </Button>
      <InstallSteps open={steps} onOpenChange={setSteps} ios={ios} />
    </section>
  );
}
