import type { ReactNode } from "react";

/** The page title of the sign-in style pages: a real heading, unlike the card's default title. */
export function AuthCardTitle({ children }: { children: ReactNode }) {
  return <h1 className="font-heading text-xl leading-snug font-medium">{children}</h1>;
}
