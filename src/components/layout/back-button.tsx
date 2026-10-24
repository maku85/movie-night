"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

import { useGroup } from "@/components/layout/group-context";
import { Button } from "@/components/ui/button";
import { canGoBackInApp } from "@/lib/navigation-history";

/** Goes back to the page the visitor came from, or to `fallbackHref` (a page of the group) when they arrived from outside. */
export function BackButton({ fallbackHref }: { fallbackHref: string }) {
  const router = useRouter();
  const { path } = useGroup();
  return (
    <Button
      type="button"
      variant="ghost"
      className="text-muted-foreground mb-2 -ml-3"
      onClick={() => (canGoBackInApp() ? router.back() : router.push(path(fallbackHref)))}
    >
      <ArrowLeft aria-hidden />
      Indietro
    </Button>
  );
}
