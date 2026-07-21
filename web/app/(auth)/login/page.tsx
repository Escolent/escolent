import Link from "next/link";
import { login } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { error, notice } = await searchParams;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Sign in to Escolent</h1>
        <p className="mt-1 text-sm text-muted">The School OS.</p>
      </div>

      {notice && (
        <p className="rounded-md border border-border bg-surface-raised px-3 py-2 text-sm text-muted">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <form action={login} className="flex flex-col gap-4">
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
            autoComplete="current-password"
            required
            className="rounded-md border border-border bg-surface px-3 py-2 text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-ring"
          />
        </label>
        <button
          type="submit"
          className="mt-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary-hover"
        >
          Sign in
        </button>
      </form>

      <p className="text-sm text-muted">
        New school?{" "}
        <Link href="/signup" className="text-accent underline">
          Create your school&apos;s account
        </Link>
      </p>
    </main>
  );
}
