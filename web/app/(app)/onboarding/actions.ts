"use server";

import { redirect } from "next/navigation";
import { getCurrentMembership } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { upsertOnboardingState } from "@/lib/onboarding/state";

// Step 0 of the conversational wizard: the fork. "choice" is never trusted
// beyond the two real branches below — anything else redirects back to the
// fork rather than silently doing nothing.
//
// Deliberately does NOT advance `step` past 'fork' here, for either branch.
// The 'class'/'teacher'/'students'/'report' screens don't exist yet (Stage
// 7) — advancing the step now would leave a membership's onboarding_state
// pointing at a screen that isn't built, which is worse than staying at
// 'fork' with the choice recorded in `choices`. Stage 7 is what actually
// advances `step`, once there's somewhere real to send them.
export async function chooseFork(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();
  const choice = String(formData.get("choice") ?? "");

  if (choice === "import") {
    await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
      choices: { fork: "import" },
    });
    // Hands off to the EXISTING import flow — never a new importer. Stage 7
    // wires import-completion back to advance onboarding_state itself.
    redirect("/import");
  }

  if (choice === "fresh") {
    await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
      choices: { fork: "fresh" },
    });
    redirect("/dashboard");
  }

  redirect("/onboarding");
}

// "I'll set this up later" — records that the fork was seen and deferred
// (useful signal, and forward-compatible with Stage 7), but never advances
// `step` and never blocks anything. The dashboard's card is what invites
// them back; this action's only job is to drop them into the app shell.
export async function skipForNow(): Promise<void> {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  await upsertOnboardingState(supabase, membership.schoolId, membership.userId, {
    choices: { fork: "later" },
  });

  redirect("/dashboard");
}
