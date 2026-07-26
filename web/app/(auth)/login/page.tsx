import Link from "next/link";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_PRIMARY } from "@/lib/styles";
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

      {notice && <Alert variant="notice">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <form action={login} className="flex flex-col gap-4">
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <SubmitButton className={`${BUTTON_PRIMARY} mt-2`} pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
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
