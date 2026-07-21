import { logout } from "@/app/(auth)/logout/actions";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { SidebarNav } from "./_components/sidebar-nav";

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
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const membership = await getCurrentMembership();

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col justify-between bg-[var(--chrome)] px-4 py-6">
        <div>
          <div className="mb-8 px-2">
            <p className="text-lg font-semibold text-[color:var(--chrome-text-active)]">Escolent</p>
            <p className="mt-0.5 text-sm text-[color:var(--chrome-text-inactive)]">
              {membership.schoolName}
            </p>
          </div>
          <SidebarNav canInvite={isAdminRole(membership.role)} />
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

      <main className="flex-1 px-8 py-8">{children}</main>
    </div>
  );
}
