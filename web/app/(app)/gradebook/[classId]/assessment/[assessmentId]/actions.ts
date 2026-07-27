"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { resolveCurrentStaffId } from "@/lib/gradebook/current-staff";
import { deriveGradeStatus, resolveMarkForStorage } from "@/lib/gradebook/marks";
import type { SaveMarksState } from "./state";

// UPDATE title/points/date/term on an existing assignment ("Edit assessment"
// disclosure, Screen 3 header — design spec §3: "entry isn't blocked by a
// wrong title"). A plain throw-on-error action, matching this codebase's
// other simple-form actions (classes/actions.ts) — unlike `saveMarks` below,
// there's no batch of typed-but-unsaved values at risk here.
export async function editAssessment(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can edit an assessment.");
  }

  const classId = String(formData.get("class_id") ?? "");
  const assignmentId = String(formData.get("assignment_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const pointsRaw = String(formData.get("points_possible") ?? "").trim();
  const dueRaw = String(formData.get("due_at") ?? "").trim();
  const termId = String(formData.get("term_id") ?? "").trim();

  if (!classId || !assignmentId) {
    throw new Error("Missing class or assessment.");
  }
  if (!title) {
    throw new Error("Give this assessment a title.");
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

  // Re-fetch (never trust a hidden field) so we can check provenance BEFORE
  // writing anything — a GC-synced assignment is one-way (ADR-009) and must
  // stay read-only here even against a crafted request.
  const { data: current, error: fetchError } = await supabase
    .from("assignments")
    .select("id, source_system")
    .eq("id", assignmentId)
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string; source_system: string | null }>();

  if (fetchError || !current) {
    throw new Error("That assessment wasn't found (or isn't in your school).");
  }
  if (current.source_system === "google_classroom") {
    throw new Error("Synced from Google Classroom — edit it there, not here.");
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

  const { error } = await supabase
    .from("assignments")
    .update({
      title,
      points_possible: pointsPossible,
      due_at: dueRaw ? new Date(dueRaw).toISOString() : null,
      term_id: resolvedTermId,
    })
    .eq("id", assignmentId)
    .eq("school_id", membership.schoolId);

  if (error) {
    throw new Error(`Could not update the assessment: ${error.message}`);
  }

  revalidatePath(`/gradebook/${classId}/assessment/${assignmentId}`);
  revalidatePath(`/gradebook/${classId}`);
  redirect(
    resolvedTermId
      ? `/gradebook/${classId}/assessment/${assignmentId}?termId=${resolvedTermId}`
      : `/gradebook/${classId}/assessment/${assignmentId}`,
  );
}

// UPSERT into `submissions`, one row per enrolled student, in ONE Server
// Action call (design spec Screen 3). Shaped for React's `useActionState`
// (returns state instead of throwing) rather than this codebase's usual
// throw-on-error convention (classes/actions.ts, report/actions.ts) — a
// thrown Error unmounts the page via the nearest error.tsx boundary, which
// would lose every mark a teacher had already typed into the other 29
// inputs on this same form. The design spec's own sad-path promise ("nothing
// was lost, your marks are still on screen") requires the form to survive a
// failed save, so this is a deliberate, justified deviation from this
// codebase's other actions.ts files, not an inconsistency.
//
// Every mark is re-validated HERE, server-side, against the assessment's own
// `points_possible` — never trusting whatever the client already validated —
// and `class_id`/`assignment_id` are re-checked as belonging to the caller's
// own school before anything is read or written (mirrors classes/actions.ts
// / report/actions.ts's own re-validation discipline).
export async function saveMarks(_prevState: SaveMarksState, formData: FormData): Promise<SaveMarksState> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    return { status: "error", message: "Only staff can enter marks.", fieldErrors: {} };
  }

  const classId = String(formData.get("class_id") ?? "");
  const assignmentId = String(formData.get("assignment_id") ?? "");
  if (!classId || !assignmentId) {
    return { status: "error", message: "Missing class or assessment.", fieldErrors: {} };
  }

  const supabase = await createClient();

  const { data: assignment, error: assignmentError } = await supabase
    .from("assignments")
    .select("id, points_possible, source_system")
    .eq("id", assignmentId)
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string; points_possible: number | null; source_system: string | null }>();

  if (assignmentError || !assignment) {
    return { status: "error", message: "This assessment wasn't found (or isn't in your school).", fieldErrors: {} };
  }

  if (assignment.source_system === "google_classroom") {
    return { status: "error", message: "Synced from Google Classroom — edit it there, not here.", fieldErrors: {} };
  }

  const { data: enrolments, error: enrolmentsError } = await supabase
    .from("enrolments")
    .select("student_id")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .is("deleted_at", null)
    .is("end_date", null)
    .returns<{ student_id: string }[]>();

  if (enrolmentsError) {
    return { status: "error", message: "Could not load this class's students.", fieldErrors: {} };
  }

  const studentIds = (enrolments ?? []).map((e) => e.student_id);
  if (studentIds.length === 0) {
    return { status: "error", message: "No students in this class yet.", fieldErrors: {} };
  }

  const { data: existing } = await supabase
    .from("submissions")
    .select("id, student_id")
    .eq("school_id", membership.schoolId)
    .eq("assignment_id", assignmentId)
    .in("student_id", studentIds)
    .is("deleted_at", null)
    .returns<{ id: string; student_id: string }[]>();

  const existingIdByStudent = new Map((existing ?? []).map((row) => [row.student_id, row.id]));
  const gradedBy = await resolveCurrentStaffId(supabase, membership.schoolId, membership.userId);
  const now = new Date().toISOString();

  const fieldErrors: Record<string, string> = {};
  const toInsert: Record<string, unknown>[] = [];
  const toUpdate: Record<string, unknown>[] = [];

  for (const studentId of studentIds) {
    const raw = String(formData.get(`mark_${studentId}`) ?? "");
    const result = resolveMarkForStorage(raw, assignment.points_possible);
    if (!result.ok) {
      fieldErrors[studentId] = result.error;
      continue;
    }

    const existingId = existingIdByStudent.get(studentId);
    const gradeStatus = deriveGradeStatus(result.value);
    const hasMark = gradeStatus === "final";

    // A brand-new blank entry needs no row at all (there is nothing to
    // record yet); but a student who ALREADY had a mark and was cleared
    // back to blank still gets written, so the clear itself is saved —
    // otherwise the existing row would go stale with its old value.
    if (!hasMark && existingId === undefined) continue;

    const row = {
      school_id: membership.schoolId,
      assignment_id: assignmentId,
      student_id: studentId,
      score: result.value.score,
      grade_label: result.value.gradeLabel,
      grade_status: gradeStatus,
      graded_by: hasMark ? gradedBy : null,
      graded_at: hasMark ? now : null,
    };

    if (existingId !== undefined) {
      toUpdate.push({ id: existingId, ...row });
    } else {
      toInsert.push(row);
    }
  }

  // Two separate calls, not one combined upsert — PostgREST's bulk
  // insert/upsert requires every row in a single call to share the same set
  // of columns, and `toInsert` rows deliberately omit `id` (letting the
  // column default generate one) while `toUpdate` rows carry the existing
  // primary key. Splitting avoids that "same columns" trap; it is NOT fully
  // atomic across the two calls (a failure between them could leave some
  // marks saved and others not) — an accepted trade-off for v1, consistent
  // with the design's own "partial saves are allowed and safe" principle,
  // not a silent gap. A future pass could wrap both in one Postgres
  // function (RPC) for true atomicity.
  if (toInsert.length > 0) {
    const { error } = await supabase.from("submissions").insert(toInsert);
    if (error) {
      return {
        status: "error",
        message: "We couldn't save those marks — nothing was lost, your marks are still on screen. Try again.",
        fieldErrors,
      };
    }
  }
  if (toUpdate.length > 0) {
    const { error } = await supabase.from("submissions").upsert(toUpdate, { onConflict: "id" });
    if (error) {
      return {
        status: "error",
        message: "We couldn't save those marks — nothing was lost, your marks are still on screen. Try again.",
        fieldErrors,
      };
    }
  }

  revalidatePath(`/gradebook/${classId}/assessment/${assignmentId}`);
  revalidatePath(`/gradebook/${classId}`);

  const errorCount = Object.keys(fieldErrors).length;
  if (errorCount > 0) {
    return {
      status: "error",
      message: `Marks saved. ${errorCount} ${errorCount === 1 ? "mark needs" : "marks need"} a fix above before ${errorCount === 1 ? "it saves" : "they save"}.`,
      fieldErrors,
    };
  }

  return { status: "success", message: "Marks saved.", fieldErrors: {} };
}
