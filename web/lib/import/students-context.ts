// Reads the school's OWN existing `students` rows as duplicate-detection
// context — used by both the mapping step (checking incoming rows against
// what's already on file) and the review step (recomputing flags live).
//
// This goes through the caller's own session client (RLS: "students: staff
// select", is_school_staff) — same as every other read in this app. No
// service-role, no bypass: a staff member can only ever see their OWN
// school's students here, which is exactly the scope this check needs.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DuplicateCandidate } from "./confidence";

interface StudentDupRow {
  first_name: string;
  last_name: string;
  dob: string | null;
}

export async function fetchDuplicateCandidates(
  supabase: SupabaseClient,
  schoolId: string,
): Promise<DuplicateCandidate[]> {
  const { data } = await supabase
    .from("students")
    .select("first_name, last_name, dob")
    .eq("school_id", schoolId)
    .is("deleted_at", null)
    .returns<StudentDupRow[]>();

  return (data ?? []).map((s) => ({
    firstName: s.first_name,
    lastName: s.last_name,
    dob: s.dob ?? "",
  }));
}
