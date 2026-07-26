import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentMembership } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getOnboardingState } from "@/lib/onboarding/state";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/lib/styles";
import { chooseFork, skipForNow } from "./actions";

export default async function OnboardingPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const state = await getOnboardingState(supabase, membership.schoolId, membership.userId);

  // Already finished — nothing to show here.
  if (state?.completedAt) {
    redirect("/dashboard");
  }

  const forkChoice = state?.choices?.fork;

  // Already chose "I have data" — the import flow is the real next step,
  // never re-ask the fork question.
  if (forkChoice === "import") {
    redirect("/import");
  }

  // Already chose "start fresh" — Stage 7's guided steps don't exist yet, so
  // give an honest confirmation instead of re-asking a question they already
  // answered, or silently doing nothing.
  if (forkChoice === "fresh") {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            You&apos;re set up to start fresh.
          </h1>
          <p className="mt-2 text-sm text-muted">
            The guided steps for your first class, students, and report card are coming very
            soon. In the meantime, you can create your first class yourself whenever you&apos;re
            ready.
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/classes" className={BUTTON_PRIMARY}>
            Go to Classes
          </Link>
          <Link href="/dashboard" className={BUTTON_SECONDARY}>
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  // No choice made yet (or "later" was chosen last time) — the fork.
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Welcome to Escolent, {membership.schoolName}.
        </h1>
        <p className="mt-2 text-sm text-muted">
          Does your school already have its records somewhere?
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <form action={chooseFork}>
          <input type="hidden" name="choice" value="import" />
          <button type="submit" className={`${BUTTON_PRIMARY} w-full justify-start`}>
            Yes — I have a spreadsheet or another system
          </button>
        </form>
        <form action={chooseFork}>
          <input type="hidden" name="choice" value="fresh" />
          <button type="submit" className={`${BUTTON_SECONDARY} w-full justify-start`}>
            No — let&apos;s start fresh
          </button>
        </form>
        <form action={skipForNow}>
          <button type="submit" className="text-left text-sm text-muted underline">
            I&apos;ll set this up later
          </button>
        </form>
      </div>
    </div>
  );
}
