import { AdminNav } from "@/components/admin/admin-nav";

// The sections sit beside the page from 1024 px and above it on a phone; each page still checks
// the admin role itself.
export default function AdminLayout({ children }: LayoutProps<"/g/[slug]/admin">) {
  return (
    <div className="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10">
      <AdminNav />
      <div className="max-w-3xl min-w-0">{children}</div>
    </div>
  );
}
