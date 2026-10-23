import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { CatalogQuery } from "@/lib/validation/catalog";

function hrefFor(query: CatalogQuery, page: number): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.genre) params.set("genre", String(query.genre));
  if (query.year) params.set("year", String(query.year));
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/catalog?${qs}` : "/catalog";
}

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
    <nav aria-label="Pagine dei risultati" className="mt-8 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link
          href={hrefFor(query, page - 1)}
          prefetch={false}
          className={buttonVariants({ variant: "outline" })}
        >
          Precedente
        </Link>
      ) : (
        <span />
      )}
      <p className="text-muted-foreground text-sm">
        Pagina {page} di {totalPages}
      </p>
      {page < totalPages ? (
        <Link
          href={hrefFor(query, page + 1)}
          prefetch={false}
          className={buttonVariants({ variant: "outline" })}
        >
          Successiva
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
