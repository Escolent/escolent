import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { createInvite } from "./actions";

interface InviteRow {
  id: string;
  email: string;
  role: string;
  token: string;
  expires_at: string;
  accepted_at: string | null;
}

export default async function InvitesPage() {
  const membership = await getCurrentMembership();

  if (!isAdminRole(membership.role)) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">Only school admins can invite colleagues.</p>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: invites } = await supabase
    .from("invites")
    .select("id, email, role, token, expires_at, accepted_at")
    .eq("school_id", membership.schoolId)
    .order("created_at", { ascending: false })
    .returns<InviteRow[]>();

  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3000";
  const protocol = host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
  const origin = `${protocol}://${host}`;

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Invite a colleague</h1>
        <p className="mt-1 text-sm text-muted">
          They&apos;ll join {membership.schoolName} — not create a new school — using the link below.
        </p>
      </div>

      <form
        action={createInvite}
        className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
      >
        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1 text-sm text-foreground">
            Email
            <input
              name="email"
              type="email"
              required
              className="rounded-md border border-border bg-surface px-3 py-2 outline-none focus:border-primary focus:ring-1 focus:ring-ring"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-foreground">
            Role
            <select
              name="role"
              defaultValue="staff"
              className="rounded-md border border-border bg-surface px-3 py-2"
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
        <button
          type="submit"
          className="self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
        >
          Create invite link
        </button>
      </form>

      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
        {(invites ?? []).map((invite) => {
          const isExpired = new Date(invite.expires_at) < new Date();
          const status = invite.accepted_at ? "accepted" : isExpired ? "expired" : "pending";
          const link = `${origin}/signup?invite_token=${invite.token}`;

          return (
            <li key={invite.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium text-foreground">{invite.email}</span>
                <span className="text-xs uppercase tracking-wide text-subtle">
                  {invite.role} · {status}
                </span>
              </div>
              {status === "pending" && (
                <code className="truncate rounded bg-surface-raised px-2 py-1 text-xs text-muted">
                  {link}
                </code>
              )}
            </li>
          );
        })}
        {(invites ?? []).length === 0 && (
          <li className="px-4 py-3 text-sm text-muted">No invites sent yet.</li>
        )}
      </ul>
    </div>
  );
}
