"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ai } from "@escolent/ai-gateway";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";

function reportPath(studentId: string): string {
  return `/students/${studentId}/report`;
}

// `flash` is a one-shot, redirect-only signal for the state-transition pulse
// (design/DESIGN-SYSTEM.md §5.3) — it must never linger, so it's carried on
// the URL from a real approve/reject redirect, not stored anywhere. A manual
// refresh of that exact URL will replay the flash once more; an accepted,
// honest trade-off rather than added client-side history-stripping logic.
function reportPathWithFlash(studentId: string, classId: string, flash: string): string {
  return `${reportPath(studentId)}?classId=${classId}&flash=${flash}`;
}

// The flagship call (plan §5). `ctx.supabase` is THIS request's own
// server-side, session-derived client (web/lib/supabase/server.ts) — never a
// service-role client — so RLS evaluates as the signed-in teacher, and the
// gateway's own pre-flight `students` read (lib/ai/gateway.ts step 1) is a
// second, independent proof the caller can actually see this student before
// anything is spent on Claude. `persist` is what turns this into a logged
// `ai_generations` row PLUS a `draft` `ai_content` row — never anything else;
// the DB trigger (ai_content_state_machine) would reject a non-draft insert
// even if this code regressed.
//
// `student_name` and `subject` are derived HERE, server-side, from
// `student_id`/`class_id` — never taken from the form. A hidden input is
// just a client's claim; if the record's own name/subject weren't
// re-resolved, a stale form (or a crafted request) could generate a comment
// that names one child but is filed against another child's record, or
// against a class the student was never enrolled in. The enrolment lookup
// below is what proves the student/class pairing is real, not just
// same-school (the composite FKs alone would allow either).
export async function generateReport(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can generate report comments.");
  }

  const studentId = String(formData.get("student_id") ?? "");
  const classId = String(formData.get("class_id") ?? "");
  const teacherNotes = String(formData.get("teacher_notes") ?? "").trim();

  if (!studentId || !classId) {
    throw new Error("Missing student or class.");
  }
  if (!teacherNotes) {
    throw new Error(
      "Add a few teacher notes first — the AI writes only from these, it never invents achievements.",
    );
  }

  const supabase = await createClient();

  const { data: student, error: studentError } = await supabase
    .from("students")
    .select("first_name, last_name")
    .eq("id", studentId)
    .maybeSingle<{ first_name: string; last_name: string }>();

  if (studentError || !student) {
    throw new Error("Student not found (or not in your school).");
  }

  const { data: enrolment, error: enrolmentError } = await supabase
    .from("enrolments")
    .select("id, classes(subject, name)")
    .eq("student_id", studentId)
    .eq("class_id", classId)
    .is("deleted_at", null)
    .is("end_date", null)
    .maybeSingle<{ id: string; classes: { subject: string | null; name: string } | null }>();

  if (enrolmentError || !enrolment) {
    throw new Error("This student isn't actively enrolled in that class.");
  }

  const studentName = `${student.first_name} ${student.last_name}`;
  const subject = enrolment.classes?.subject || enrolment.classes?.name || "General";

  await ai.run(
    "report_card.comment",
    { student_name: studentName, subject, teacher_notes: teacherNotes },
    {
      supabase,
      schoolId: membership.schoolId,
      persist: {
        contentType: "report_card.comment",
        subjectStudentId: studentId,
        classId,
      },
    },
  );

  revalidatePath(reportPath(studentId));
}

// draft -> approved. approved_by is set to the CURRENT signed-in user's own
// id (never client-supplied) — the ai_content_state_machine trigger
// independently re-validates that this id is an active owner/admin/staff
// member of the row's own school before it accepts the transition, so this
// is defense in depth, not the only check.
//
// Approval is bound to the EXACT body the approver was looking at, not just
// to a content_id. Without this, two staff viewing the same draft race: A
// opens the page (sees body X), B edits it to Y, A clicks Approve — A would
// approve Y while believing they approved X, and the state-machine trigger
// can't catch this because the edit happened *before* approval, on a row
// that was still legitimately `draft`. `expected_body` (the page's rendered
// text at the moment Approve was clicked) is re-checked against a fresh read
// here; any mismatch means the draft changed underneath the approver and
// must fail loudly rather than silently approve different text. The
// `.eq("status", "draft")` on the update is a second, tighter race guard for
// the (much smaller) window between that fresh read and the write itself.
export async function approveDraft(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can approve a draft.");
  }

  const studentId = String(formData.get("student_id") ?? "");
  const classId = String(formData.get("class_id") ?? "");
  const contentId = String(formData.get("content_id") ?? "");
  const expectedBody = String(formData.get("expected_body") ?? "");
  if (!contentId) {
    throw new Error("Missing draft id.");
  }

  const supabase = await createClient();

  const { data: current, error: fetchError } = await supabase
    .from("ai_content")
    .select("body, edited_body, status")
    .eq("id", contentId)
    .maybeSingle<{
      body: { text: string } | null;
      edited_body: { text: string } | null;
      status: string;
    }>();

  if (fetchError || !current) {
    throw new Error("Could not load the draft to approve.");
  }
  if (current.status !== "draft") {
    throw new Error("This draft is no longer awaiting approval — reload the page.");
  }

  const currentBody = current.edited_body?.text ?? current.body?.text ?? "";
  if (currentBody !== expectedBody) {
    throw new Error(
      "This draft's text changed since you loaded the page (someone may have edited it). " +
        "Reload and review the current text before approving.",
    );
  }

  const { error, count } = await supabase
    .from("ai_content")
    .update({ status: "approved", approved_by: membership.userId }, { count: "exact" })
    .eq("id", contentId)
    .eq("status", "draft");

  if (error) {
    throw new Error(`Could not approve: ${error.message}`);
  }
  if (!count) {
    throw new Error("This draft was already acted on by someone else — reload the page.");
  }

  revalidatePath(reportPath(studentId));
  redirect(reportPathWithFlash(studentId, classId, "approved"));
}

// draft -> rejected, or approved -> rejected (both legal edges).
export async function rejectDraft(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can reject a draft.");
  }

  const studentId = String(formData.get("student_id") ?? "");
  const classId = String(formData.get("class_id") ?? "");
  const contentId = String(formData.get("content_id") ?? "");
  if (!contentId) {
    throw new Error("Missing draft id.");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("ai_content").update({ status: "rejected" }).eq("id", contentId);

  if (error) {
    throw new Error(`Could not reject: ${error.message}`);
  }

  revalidatePath(reportPath(studentId));
  redirect(reportPathWithFlash(studentId, classId, "rejected"));
}

// Writes `edited_body` only — never `body` (the AI's original output stays
// on the row, untouched, as the record of what the model actually produced).
// If this row is currently 'approved' (or 'published'), the DB trigger
// force-demotes it back to 'draft' and clears approved_by/approved_at the
// instant this UPDATE lands — that's not something this action does or could
// override; it's enforced even against a bug here. The UI copy on the page
// says so up front rather than surprising anyone.
export async function editDraftBody(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can edit a draft.");
  }

  const studentId = String(formData.get("student_id") ?? "");
  const contentId = String(formData.get("content_id") ?? "");
  const editedText = String(formData.get("edited_body") ?? "").trim();
  if (!contentId) {
    throw new Error("Missing draft id.");
  }
  if (!editedText) {
    throw new Error("Edited text cannot be empty.");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_content")
    .update({ edited_body: { text: editedText } })
    .eq("id", contentId);

  if (error) {
    throw new Error(`Could not save the edit: ${error.message}`);
  }

  revalidatePath(reportPath(studentId));
}
