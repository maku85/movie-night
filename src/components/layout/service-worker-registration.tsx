"use client";

import { useEffect } from "react";
import { captureInstallPrompt } from "@/lib/pwa-install";

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js");
    }
    return captureInstallPrompt();
  }, []);
  return null;
}
