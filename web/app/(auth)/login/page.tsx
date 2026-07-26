import Link from "next/link";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { Logo } from "@/components/ui/logo";
import { BUTTON_PRIMARY } from "@/lib/styles";
import { AuthSplit, AuthTagline, AuthTrustLine } from "../_components/auth-split";
import { login } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { error, notice } = await searchParams;

  return (
    <AuthSplit
      brand={<Logo variant="full" tone="mono" size={26} />}
      copy={
        <>
          <AuthTagline
            heading="The School OS."
            body="Student records, reports, attendance, fees and the parent app — one login."
          />
          <AuthTrustLine />
        </>
      }
    >
      <div>
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-muted mt-1 text-sm">Welcome back.</p>
      </div>

      {notice && <Alert variant="notice">{notice}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <form action={login} className="flex flex-col gap-4">
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <SubmitButton className={`${BUTTON_PRIMARY} mt-2`} pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>

      <p className="text-muted text-sm">
        New school?{" "}
        <Link href="/signup" className="text-accent underline">
          Create an account
        </Link>
      </p>
    </AuthSplit>
  );
}
