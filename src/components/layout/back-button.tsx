"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { canGoBackInApp } from "@/lib/navigation-history";

/** Goes back to the page the visitor came from, or to `fallbackHref` when they arrived from outside. */
export function BackButton({ fallbackHref }: { fallbackHref: string }) {
  const router = useRouter();
  return (
    <Button
      type="button"
      variant="ghost"
      className="text-muted-foreground mb-2 -ml-3"
      onClick={() => (canGoBackInApp() ? router.back() : router.push(fallbackHref))}
    >
      <ArrowLeft aria-hidden />
      Indietro
    </Button>
  );
}
