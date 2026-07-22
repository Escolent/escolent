"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// Active-route highlighting needs usePathname(), which needs "use client" —
// but AppLayout must stay a Server Component (it's the auth guard). This is
// the small client boundary that isolates just the active-state comparison;
// no auth logic lives here, `canInvite` is computed server-side and passed
// down as a plain prop (design/DESIGN-SYSTEM.md §8.1).
const LINKS: { href: string; label: string; exact: boolean }[] = [
  { href: "/dashboard", label: "Dashboard", exact: true },
  { href: "/classes", label: "Classes", exact: false },
  { href: "/students", label: "Students", exact: false },
  { href: "/import", label: "Import students", exact: false },
];

export function SidebarNav({ canInvite }: { canInvite: boolean }): ReactNode {
  const pathname = usePathname();
  const isActive = (href: string, exact: boolean): boolean =>
    exact ? pathname === href : pathname.startsWith(href);

  return (
    <nav className="flex flex-col gap-1 text-sm">
      {LINKS.map((l) => (
        <NavItem key={l.href} href={l.href} label={l.label} active={isActive(l.href, l.exact)} />
      ))}
      {canInvite && (
        <NavItem
          href="/settings/invites"
          label="Invite a colleague"
          active={isActive("/settings", false)}
        />
      )}
    </nav>
  );
}

function NavItem({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={
        active
          ? "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-[color:var(--chrome-text-active)] bg-[var(--chrome-row-active)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chrome-ring)]"
          : "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-[color:var(--chrome-text-inactive)] transition-colors duration-200 hover:bg-[var(--chrome-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chrome-ring)]"
      }
    >
      <span
        className={
          active
            ? "size-2 shrink-0 rounded-full bg-[var(--chrome-icon-active)]"
            : "size-2 shrink-0 rounded-full bg-[var(--chrome-icon-inactive)]"
        }
        aria-hidden="true"
      />
      {label}
    </Link>
  );
}
