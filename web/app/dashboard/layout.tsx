import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { signOut } from "@/app/login/actions";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/photos", label: "Photos" },
  { href: "/dashboard/messages", label: "Messages" },
  { href: "/dashboard/birthday", label: "Birthday" },
  { href: "/dashboard/surprises", label: "Surprises" },
  { href: "/dashboard/wishes", label: "Wishes" },
  { href: "/dashboard/devices", label: "Devices" },
  { href: "/dashboard/settings", label: "Settings" },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-4xl px-4 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3 py-6">
        <Link href="/dashboard" className="font-serif text-2xl text-rose-ink">
          Our Little Window
        </Link>
        <nav className="flex flex-wrap items-center gap-1 text-sm">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 hover:bg-rose-50">
              {n.label}
            </Link>
          ))}
          <form action={signOut}>
            <button className="rounded-lg px-3 py-1.5 text-stone-500 hover:bg-stone-100">Sign out</button>
          </form>
        </nav>
      </header>
      {children}
    </div>
  );
}
