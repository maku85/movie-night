import Link from "next/link";

const links = [
  ["/admin", "Panoramica"],
  ["/admin/settings", "Impostazioni"],
  ["/admin/providers", "Servizi"],
  ["/admin/members", "Membri"],
  ["/admin/invitations", "Inviti"],
  ["/admin/selections", "Proiezione"],
  ["/admin/audit", "Attività"],
] as const;

export function AdminNav() {
  return (
    <nav aria-label="Amministrazione" className="flex gap-2 overflow-x-auto pb-3">
      {links.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          className="border-border hover:bg-muted shrink-0 rounded-full border px-3 py-1.5 text-sm"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
