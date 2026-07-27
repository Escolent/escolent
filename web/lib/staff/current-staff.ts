// Not a pure function (it queries the DB) — no unit test, matching this
// codebase's own convention that only the Supabase-free pure-logic modules
// (web/lib/terms/terms.ts, web/lib/gradebook/marks.ts, web/lib/attendance/*)
// are unit-tested, the same way web/lib/session.ts and every actions.ts file
// are exercised only via the RLS suite / manual QA.
//
// Relocated 2026-07-27 from web/lib/gradebook/current-staff.ts to this
// neutral home: "what's my own staff.id at this school" is a generic
// session-adjacent question, not a gradebook one — Attendance became the
// second feature needing it (attendance_registers.submitted_by, plus
// attendance's AI-provenance columns), the same trigger that moved terms.ts.
//
// `assignments.created_by`/`submissions.graded_by`/`attendance_registers.
// submitted_by` are all composite FKs to `staff (id, school_id)` (matching
// classes.homeroom_staff_id's existing pattern) — NOT auth.users(id)
// directly, unlike ai_content.approved_by. getCurrentMembership() only
// returns the signed-in user's auth id, so every write that sets one of
// these columns needs this one extra lookup first.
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
