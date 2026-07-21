import Link from "next/link";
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

      {error && (
        <p className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <form action={signup} className="flex flex-col gap-4">
        {isInvited && <input type="hidden" name="invite_token" value={inviteToken} />}

        {!isInvited && (
          <label className="flex flex-col gap-1 text-sm text-foreground">
            School name
            <input
              name="school_name"
              type="text"
              placeholder="e.g. Riverside Prep"
              required
              className="rounded-md border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-ring"
            />
          </label>
        )}

        <label className="flex flex-col gap-1 text-sm text-foreground">
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            className="rounded-md border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-ring"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          Password
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={6}
            required
            className="rounded-md border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-ring"
          />
        </label>
        <button
          type="submit"
          className="mt-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary-hover"
        >
          {isInvited ? "Join school" : "Create school"}
        </button>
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
