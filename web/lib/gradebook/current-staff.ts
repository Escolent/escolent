// Not a pure function (it queries the DB) — no unit test, matching this
// codebase's own convention that only lib/gradebook's Supabase-free modules
// (terms.ts, marks.ts) are unit-tested, the same way web/lib/session.ts and
// every actions.ts file are exercised only via the RLS suite / manual QA.
//
// `assignments.created_by` and `submissions.graded_by` are composite FKs to
// `staff (id, school_id)` (matching classes.homeroom_staff_id's existing
// pattern) — NOT auth.users(id) directly, unlike ai_content.approved_by.
// getCurrentMembership() only returns the signed-in user's auth id, so every
// write that sets one of these columns needs this one extra lookup first.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Returns the caller's own `staff.id` at this school, or `null` if they
 * hold a membership (e.g. an owner) with no matching `staff` HR record —
 * both columns this feeds are nullable for exactly that reason; a missing
 * staff row must never block saving a mark or creating an assessment. */
export async function resolveCurrentStaffId(
  supabase: SupabaseClient,
  schoolId: string,
  userId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("staff")
    .select("id")
    .eq("school_id", schoolId)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string }>();
  return data?.id ?? null;
}
