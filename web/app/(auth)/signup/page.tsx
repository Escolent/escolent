import Link from "next/link";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { Logo } from "@/components/ui/logo";
import { createClient } from "@/lib/supabase/server";
import { BUTTON_PRIMARY } from "@/lib/styles";
import { AuthSplit, AuthTagline, AuthTrustLine } from "../_components/auth-split";
import { signup } from "./actions";

type InvitePreview = { school_name: string; email: string };

// Calls public.resolve_invite_preview (migration 20260726100000) — the one
// deliberate anon-callable exception documented there. Runs as `anon` (no
// session exists yet at /signup) via the same server client every other
// unauthenticated auth-flow call uses. Resolves to null for any invalid,
// expired, already-accepted, or nonexistent token — the page degrades
// gracefully rather than treating that as fatal (see the fallback copy below).
async function resolveInvitePreview(token: string): Promise<InvitePreview | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("resolve_invite_preview", { p_token: token })
    .maybeSingle();
  if (error || !data) return null;
  return data as InvitePreview;
}

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; invite_token?: string }>;
}) {
  const { error, invite_token: inviteToken } = await searchParams;
  const isInvited = Boolean(inviteToken);
  const invitePreview = isInvited ? await resolveInvitePreview(inviteToken!) : null;

  return (
    <AuthSplit
      brand={<Logo variant="full" tone="mono" size={26} />}
      copy={
        isInvited ? (
          invitePreview ? (
            <>
              <div className="max-w-xs">
                <p className="text-sm text-white/65">You&apos;ve been invited to</p>
                <p className="mt-1 text-[32px] leading-[1.15] font-bold tracking-tight text-white">
                  {invitePreview.school_name}
                </p>
              </div>
              <AuthTrustLine />
            </>
          ) : (
            <>
              <AuthTagline
                heading="You're joining a school."
                body="Sign up with the same email address your invite was sent to."
              />
              <AuthTrustLine />
            </>
          )
        ) : (
          <>
            <AuthTagline
              heading="Set up your school in a minute."
              body="You'll be the owner of a brand-new, empty school — invite your team and start adding classes right after."
            />
            <AuthTrustLine />
          </>
        )
      }
    >
      <div>
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          {isInvited ? "Join your school" : "Create your school's account"}
        </h1>
        <p className="text-muted mt-1 text-sm">
          {isInvited ? "Use the email your invite was sent to." : "One login for your whole school."}
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {isInvited && !invitePreview && (
        <Alert variant="warning">
          We couldn&apos;t confirm this invite link — it may have expired or already been used. You
          can still try signing up with the email it was sent to.
        </Alert>
      )}

      <form action={signup} className="flex flex-col gap-4">
        {isInvited && <input type="hidden" name="invite_token" value={inviteToken} />}

        {!isInvited && (
          <Field
            label="School name"
            name="school_name"
            placeholder="e.g. Riverside Prep"
            required
          />
        )}

        {isInvited && invitePreview ? (
          <div className="text-foreground flex flex-col gap-1 text-sm">
            Invited as
            <div className="bg-surface-raised text-foreground flex h-11 items-center gap-2 rounded-md px-3 text-sm">
              <span aria-hidden="true">✉</span> {invitePreview.email}
            </div>
            <input type="hidden" name="email" value={invitePreview.email} />
          </div>
        ) : (
          <Field label="Email" name="email" type="email" autoComplete="email" required />
        )}

        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          required
        />
        <SubmitButton
          className={`${BUTTON_PRIMARY} mt-2`}
          pendingLabel={isInvited ? "Joining…" : "Creating…"}
        >
          {isInvited ? "Join school" : "Create school"}
        </SubmitButton>
      </form>

      <p className="text-muted text-sm">
        Already have an account?{" "}
        <Link href="/login" className="text-accent underline">
          Sign in
        </Link>
      </p>
    </AuthSplit>
  );
}
