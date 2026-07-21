import Link from "next/link";
import { logout } from "@/app/(auth)/logout/actions";
import { getCurrentMembership, isAdminRole } from "@/lib/session";

// Every route under (app) is product surface — this layout IS the guard:
// getCurrentMembership() redirects to /login if there's no active session,
// so no page below this needs to repeat that check.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const membership = await getCurrentMembership();

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col justify-between border-r border-border bg-surface px-4 py-6">
        <div>
          <div className="mb-8 px-2">
            <p className="text-lg font-semibold text-foreground">Escolent</p>
            <p className="mt-0.5 text-sm text-muted">{membership.schoolName}</p>
          </div>
          <nav className="flex flex-col gap-1 text-sm">
            <Link href="/dashboard" className="rounded-md px-3 py-2 text-foreground hover:bg-surface-raised">
              Dashboard
            </Link>
            <Link href="/classes" className="rounded-md px-3 py-2 text-foreground hover:bg-surface-raised">
              Classes
            </Link>
            <Link href="/students" className="rounded-md px-3 py-2 text-foreground hover:bg-surface-raised">
              Students
            </Link>
            {isAdminRole(membership.role) && (
              <Link
                href="/settings/invites"
                className="rounded-md px-3 py-2 text-foreground hover:bg-surface-raised"
              >
                Invite a colleague
              </Link>
            )}
          </nav>
        </div>

        <div className="flex flex-col gap-2 border-t border-border px-2 pt-4 text-sm">
          <p className="truncate text-muted">{membership.email}</p>
          <p className="text-xs font-medium uppercase tracking-wide text-subtle">{membership.role}</p>
          <form action={logout}>
            <button type="submit" className="text-left text-danger hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <main className="flex-1 px-8 py-8">{children}</main>
    </div>
  );
}
