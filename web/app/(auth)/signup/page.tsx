import Link from "next/link";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_PRIMARY } from "@/lib/styles";
import { signup } from "./actions";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; invite_token?: string }>;
}) {
  const { error, invite_token: inviteToken } = await searchParams;
  const isInvited = Boolean(inviteToken);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">
          {isInvited ? "Join your school on Escolent" : "Create your school's account"}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {isInvited
            ? "Sign up with the same email address your invite was sent to."
            : "You'll be the owner of a brand-new, empty school — rename it and start adding classes and students right after."}
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <form action={signup} className="flex flex-col gap-4">
        {isInvited && <input type="hidden" name="invite_token" value={inviteToken} />}

        {!isInvited && (
          <Field label="School name" name="school_name" placeholder="e.g. Riverside Prep" required />
        )}

        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          required
        />
        <SubmitButton className={`${BUTTON_PRIMARY} mt-2`} pendingLabel={isInvited ? "Joining…" : "Creating…"}>
          {isInvited ? "Join school" : "Create school"}
        </SubmitButton>
      </form>

      <p className="text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="text-accent underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
