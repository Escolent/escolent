import { logout } from "@/app/(auth)/logout/actions";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { Logo } from "@/components/ui/logo";
import { SidebarNav } from "./_components/sidebar-nav";
import { MobileShell } from "./_components/mobile-shell";

// Every route under (app) is product surface — this layout IS the guard:
// getCurrentMembership() redirects to /login if there's no active session,
// so no page below this needs to repeat that check.
//
// The sidebar is the navy --chrome surface (design/DESIGN-SYSTEM.md §2.2/§8.1)
// — landing/app/page.tsx's own hero mockup has been showing visitors a
// navy-sidebar product since before this product existed; this makes it
// real. Active-route highlighting needs usePathname(), so that piece is
// extracted into SidebarNav (a small client component) — AppLayout itself
// stays a Server Component, since it's the auth guard above.
//
// Responsive shell (design/DESIGN-SYSTEM.md v1.1 §3.2): the persistent rail
// below is now `hidden md:flex` — below `md`, <MobileShell> takes over with
// a sticky top bar + hamburger-triggered drawer, reusing the exact same
// <SidebarNav> and --chrome tokens. This was the single biggest gap in the
// design audit: the rail used to render fixed at every width, leaving
// ~71px of usable content on a 375px phone.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const membership = await getCurrentMembership();
  const canInvite = isAdminRole(membership.role);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <MobileShell
        schoolName={membership.schoolName}
        email={membership.email}
        role={membership.role}
        canInvite={canInvite}
      />

      <aside className="hidden w-60 shrink-0 flex-col justify-between bg-[var(--chrome)] px-4 py-6 md:flex">
        <div>
          <div className="mb-8 px-2">
            <div className="flex items-center gap-2">
              <Logo variant="mark" tone="mono" size={22} decorative />
              <p className="text-lg font-semibold text-[color:var(--chrome-text-active)]">
                Escolent
              </p>
            </div>
            <p className="mt-0.5 text-sm text-[color:var(--chrome-text-inactive)]">
              {membership.schoolName}
            </p>
          </div>
          <SidebarNav canInvite={canInvite} />
        </div>

        <div className="flex flex-col gap-2 border-t border-[var(--chrome-border)] px-2 pt-4 text-sm">
          <p className="truncate text-[color:var(--chrome-text-inactive)]">{membership.email}</p>
          <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--chrome-text-inactive)]">
            {membership.role}
          </p>
          <form action={logout}>
            <button
              type="submit"
              className="text-left text-[color:var(--chrome-danger)] hover:underline"
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <main className="flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
    </div>
  );
}
