import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { CatalogQuery } from "@/lib/validation/catalog";
import { catalogHref } from "./catalog-href";

export function Pagination({
  query,
  page,
  totalPages,
}: {
  query: CatalogQuery;
  page: number;
  totalPages: number;
}) {
  if (totalPages <= 1) {
    return null;
  }
  return (
    <PageNav
      label="Pagine dei risultati"
      page={page}
      totalPages={totalPages}
      hrefFor={(target) => catalogHref(query, { page: target })}
    />
  );
}

/** Previous and next with the page number between them; the same bar for every paged list. */
export function PageNav({
  label,
  page,
  totalPages,
  hrefFor,
}: {
  label: string;
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
}) {
  return (
    <nav aria-label={label} className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
      {page > 1 ? (
        <Link
          href={hrefFor(page - 1)}
          prefetch={false}
          className={buttonVariants({ variant: "outline", className: "justify-self-start" })}
        >
          <ChevronLeft aria-hidden />
          Precedente
        </Link>
      ) : (
        <span />
      )}
      <p className="text-muted-foreground text-sm tabular-nums">
        Pagina {page} di {totalPages}
      </p>
      {page < totalPages ? (
        <Link
          href={hrefFor(page + 1)}
          prefetch={false}
          className={buttonVariants({ variant: "outline", className: "justify-self-end" })}
        >
          Successiva
          <ChevronRight aria-hidden />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
