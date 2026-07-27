"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { resolveCurrentStaffId } from "@/lib/gradebook/current-staff";

// INSERT into `assignments` ("New assessment", Screen 2 -> 3). UI vocabulary
// is "assessment" (design spec pt 5); the table stays `assignments`. Per
// non-negotiable #1's spirit — a Server Action must never trust an id typed
// into a hidden field — class_id and term_id (if supplied) are BOTH
// re-validated as belonging to the caller's own school before this writes
// anything, mirroring classes/actions.ts and report/actions.ts.
export async function createAssessment(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can create an assessment.");
  }

  const classId = String(formData.get("class_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const pointsRaw = String(formData.get("points_possible") ?? "").trim();
  const dueRaw = String(formData.get("due_at") ?? "").trim();
  const termId = String(formData.get("term_id") ?? "").trim();

  if (!classId) {
    throw new Error("Missing class.");
  }
  if (!title) {
    throw new Error('Give this assessment a title — e.g. "Term 3 test".');
  }

  let pointsPossible: number | null = null;
  if (pointsRaw !== "") {
    const parsed = Number(pointsRaw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error('"Out of" must be a positive number.');
    }
    pointsPossible = parsed;
  }

  const supabase = await createClient();

  const { data: klass, error: classError } = await supabase
    .from("classes")
    .select("id")
    .eq("id", classId)
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string }>();

  if (classError || !klass) {
    throw new Error("That class wasn't found (or isn't in your school).");
  }

  let resolvedTermId: string | null = null;
  if (termId) {
    const { data: term } = await supabase
      .from("terms")
      .select("id")
      .eq("id", termId)
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .maybeSingle<{ id: string }>();
    if (!term) {
      throw new Error("That term wasn't found (or isn't in your school).");
    }
    resolvedTermId = term.id;
  }

  const createdBy = await resolveCurrentStaffId(supabase, membership.schoolId, membership.userId);

  const { data: assignment, error } = await supabase
    .from("assignments")
    .insert({
      school_id: membership.schoolId,
      class_id: classId,
      term_id: resolvedTermId,
      title,
      points_possible: pointsPossible,
      due_at: dueRaw ? new Date(dueRaw).toISOString() : null,
      created_by: createdBy,
    })
    .select("id")
    .single<{ id: string }>();

  if (error || !assignment) {
    throw new Error(`Could not create the assessment: ${error?.message ?? "unknown error"}`);
  }

  revalidatePath(`/gradebook/${classId}`);
  redirect(
    resolvedTermId
      ? `/gradebook/${classId}/assessment/${assignment.id}?termId=${resolvedTermId}`
      : `/gradebook/${classId}/assessment/${assignment.id}`,
  );
}
