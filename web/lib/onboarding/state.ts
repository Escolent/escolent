// Read/upsert helpers for `onboarding_state` (migration 20260726120000).
// Goes through the caller's OWN session client — RLS ("onboarding_state: own
// row select/insert/update") is what actually confines this to the signed-in
// user's own row, scoped to a school they're a member of; the .eq() filters
// below are query-shape convenience, not the safety mechanism. No
// service-role, no bypass, same discipline as every other read/write in
// web/lib/import/.
import type { SupabaseClient } from "@supabase/supabase-js";

export type OnboardingStep = "fork" | "class" | "teacher" | "students" | "report" | "done";

export interface OnboardingState {
  step: OnboardingStep;
  choices: Record<string, unknown>;
  completedAt: string | null;
}

interface OnboardingStateRow {
  step: OnboardingStep;
  choices: Record<string, unknown> | null;
  completed_at: string | null;
}

/**
 * Returns `null` if no row exists yet — either a membership that has never
 * touched onboarding, or a school that predates this migration entirely.
 * Callers must treat `null` as "not started," never as an error to surface;
 * a transient read failure degrades to the same `null` rather than throwing,
 * so a flaky query never blocks the dashboard from rendering (mirrors the
 * existing count-query discipline on that page).
 */
export async function getOnboardingState(
  supabase: SupabaseClient,
  schoolId: string,
  userId: string,
): Promise<OnboardingState | null> {
  const { data, error } = await supabase
    .from("onboarding_state")
    .select("step, choices, completed_at")
    .eq("school_id", schoolId)
    .eq("user_id", userId)
    .maybeSingle()
    .returns<OnboardingStateRow>();

  if (error || !data) return null;

  return {
    step: data.step,
    choices: data.choices ?? {},
    completedAt: data.completed_at,
  };
}

/**
 * Upserts the caller's own row, keyed on the (school_id, user_id) unique
 * index the migration defines. Only the fields present in `patch` are
 * written — omitting a field leaves it untouched on an existing row (Supabase
 * upsert only includes the columns present in the payload in its
 * ON CONFLICT DO UPDATE SET list), while a first-ever write for this
 * membership falls back to the column defaults (`step` defaults to `'fork'`,
 * `choices` to `{}`) for whichever fields are omitted.
 */
export async function upsertOnboardingState(
  supabase: SupabaseClient,
  schoolId: string,
  userId: string,
  patch: Partial<Pick<OnboardingState, "step" | "choices" | "completedAt">>,
): Promise<void> {
  const row: Record<string, unknown> = {
    school_id: schoolId,
    user_id: userId,
    updated_at: new Date().toISOString(),
  };
  if (patch.step !== undefined) row.step = patch.step;
  if (patch.choices !== undefined) row.choices = patch.choices;
  if (patch.completedAt !== undefined) row.completed_at = patch.completedAt;

  const { error } = await supabase
    .from("onboarding_state")
    .upsert(row, { onConflict: "school_id,user_id" });

  if (error) {
    throw new Error(`Could not save onboarding progress: ${error.message}`);
  }
}
