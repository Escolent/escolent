import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_PRIMARY, SELECT_BASE } from "@/lib/styles";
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

      <Card className="flex flex-col gap-3">
        <form action={createInvite} className="flex flex-col gap-3">
          {/* Stacks below sm — email + role side-by-side with no fallback
              was a real mobile squeeze (design/DESIGN-SYSTEM.md v1.1 §3.3). */}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Field label="Email" name="email" type="email" required className="flex-1" />
            <label className="flex flex-col gap-1 text-sm text-foreground">
              Role
              <select name="role" defaultValue="staff" className={SELECT_BASE}>
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
            </label>
          </div>
          <SubmitButton className={`${BUTTON_PRIMARY} self-start`} pendingLabel="Creating…">
            Create invite link
          </SubmitButton>
        </form>
      </Card>

      <List>
        {(invites ?? []).map((invite) => {
          const isExpired = new Date(invite.expires_at) < new Date();
          const status = invite.accepted_at ? "accepted" : isExpired ? "expired" : "pending";
          const link = `${origin}/signup?invite_token=${invite.token}`;

          return (
            <ListRow key={invite.id} className="sm:flex-col sm:items-start sm:gap-1">
              <div className="flex w-full items-center justify-between">
                <span className="text-sm font-medium text-foreground">{invite.email}</span>
                <span className="text-xs uppercase tracking-wide text-subtle">
                  {invite.role} · {status}
                </span>
              </div>
              {status === "pending" && (
                <code className="w-full truncate rounded bg-surface-raised px-2 py-1 text-xs text-muted">
                  {link}
                </code>
              )}
            </ListRow>
          );
        })}
        {(invites ?? []).length === 0 && <ListRowEmpty>No invites sent yet.</ListRowEmpty>}
      </List>
    </div>
  );
}
