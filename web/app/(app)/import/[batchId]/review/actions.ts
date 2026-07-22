"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { STUDENT_TARGET_FIELDS, type MappedStudentRow } from "@/lib/import/confidence";
import { toNullable } from "@/lib/import/mapping";

interface PostgrestLikeError {
  code?: string;
  message: string;
}

function redirectToReviewWithError(batchId: string, message: string): never {
  redirect(`/import/${batchId}/review?error=${encodeURIComponent(message)}`);
}

function redirectToReviewWithNotice(batchId: string, message: string): never {
  redirect(`/import/${batchId}/review?notice=${encodeURIComponent(message)}`);
}

// Friendly, per-row wording for the ways a single INSERT INTO students can
// fail — this is what keeps ONE bad row from crashing the whole batch (the
// exact thing import_rows.status = 'quarantined' exists to prevent, per
// migration 20260718120000's own comment on that table).
function describeInsertError(error: PostgrestLikeError): string {
  if (error.code === "23505") {
    return "Already imported — a student with this source system + external ID already exists, so this row was skipped rather than duplicated.";
  }
  if (error.code === "23514") {
    return "This row's enrollment status isn't one we recognize (must be applicant, enrolled, withdrawn, or alumnus) — fix it and try again.";
  }
  if (error.code === "23502") {
    return "A required field was empty when we tried to save this student.";
  }
  return `Could not save this student: ${error.message}`;
}

/**
 * Commits ONE import_rows row: INSERT INTO students (RLS: "students: staff
 * insert"), then INSERT INTO external_id_map if it has a real external_id
 * (RLS: "external_id_map: staff insert"), then marks the import_rows row
 * committed. Returns a friendly outcome string on ANY failure instead of
 * throwing, so a caller committing many rows in a loop can keep going
 * after one bad row.
 *
 * ATOMIC CLAIM (fixes a real race found by staff-reviewer adversarial
 * review): a double-click on "Approve & commit", or two overlapping
 * "commit all clean rows" requests, used to be able to insert the SAME
 * import_rows row into `students` TWICE — the students_school_source_
 * external_uidx dedup index only protects rows that carry a real
 * external_id, so a hand-typed CSV row without one (exactly the messy
 * population this feature exists to rescue) had no protection at all, and
 * the second commit's `committed_entity_id` write would silently
 * overwrite the first, orphaning that first student from `undoImport`
 * (which only ever looks at the CURRENT committed_entity_id) forever.
 * Fixed the same way `approveDraft` in the report-card flow already
 * guards against its own double-approval race: read the row's current
 * status, then flip it to 'committed' with a conditional UPDATE gated on
 * that SAME observed status. Postgres serializes concurrent UPDATEs to
 * one row, so of two racing requests exactly one wins the claim (count=1)
 * and the other's WHERE clause fails to match (count=0) and bails before
 * ever touching `students` — closing the race for both approveRow AND
 * commitAllClean (each row it loops over is claimed independently).
 *
 * NOT wrapped in a single database transaction — supabase-js issues each of
 * these as its own request/statement, and wrapping them together would
 * need a new Postgres function (an actual schema migration), which is
 * explicitly out of scope for this slice. In the rare case the `students`
 * insert succeeds but the `external_id_map` insert then fails, the student
 * row is still real and still marked committed (committed_entity_id is
 * set) — it just won't have an id-map entry, so a LATER re-import of the
 * same external_id wouldn't recognise it as "already imported". Flagged as
 * a known limitation, not silently accepted.
 */
async function commitOneRow(
  supabase: SupabaseClient,
  schoolId: string,
  rowId: string,
  mapped: MappedStudentRow,
): Promise<{ ok: true; studentId: string; warning?: string } | { ok: false; message: string }> {
  const firstName = (mapped.first_name ?? "").trim();
  const lastName = (mapped.last_name ?? "").trim();
  if (!firstName || !lastName) {
    return { ok: false, message: "First and last name are both required — edit this row before approving it." };
  }

  const { data: current } = await supabase
    .from("import_rows")
    .select("status")
    .eq("id", rowId)
    .maybeSingle<{ status: string }>();
  if (!current) {
    return { ok: false, message: "This row could not be found." };
  }
  if (current.status === "committed") {
    return { ok: false, message: "This row was already committed (maybe in another tab) — reload to see it." };
  }

  const { error: claimError, count } = await supabase
    .from("import_rows")
    .update({ status: "committed" }, { count: "exact" })
    .eq("id", rowId)
    .eq("status", current.status);
  if (claimError) {
    return { ok: false, message: `Could not claim this row: ${claimError.message}` };
  }
  if (!count) {
    return { ok: false, message: "This row was already committed by someone else just now — reload to see it." };
  }

  const { data: student, error: insertError } = await supabase
    .from("students")
    .insert({
      school_id: schoolId,
      external_id: toNullable(mapped.external_id),
      source_system: toNullable(mapped.source_system),
      first_name: firstName,
      last_name: lastName,
      preferred_name: toNullable(mapped.preferred_name),
      dob: toNullable(mapped.dob),
      gender: toNullable(mapped.gender),
      enrollment_status: mapped.enrollment_status ?? "",
      admission_date: toNullable(mapped.admission_date),
    })
    .select("id")
    .single<{ id: string }>();

  if (insertError || !student) {
    const message = describeInsertError(insertError ?? { message: "unknown error" });
    // Release the claim — restore the row's PRIOR status (not hardcoded)
    // so it's retryable, rather than leaving it stuck at 'committed' with
    // no committed_entity_id, which would be a worse, unrecoverable dead
    // state than the race this claim exists to close.
    await supabase.from("import_rows").update({ status: current.status, error: message }).eq("id", rowId);
    return { ok: false, message };
  }

  let warning: string | undefined;
  const externalId = toNullable(mapped.external_id);
  if (externalId !== null) {
    const { error: mapError } = await supabase.from("external_id_map").insert({
      school_id: schoolId,
      entity_table: "students",
      entity_id: student.id,
      source_system: toNullable(mapped.source_system) ?? "unknown",
      external_id: externalId,
    });
    if (mapError) {
      warning = `Saved the student, but couldn't record the external-ID mapping (${mapError.message}).`;
    }
  }

  // status is already 'committed' from the claim above — this write only
  // needs to add the id and clear any stale error.
  const { error: updateError } = await supabase
    .from("import_rows")
    .update({ committed_entity_id: student.id, mapped, error: null })
    .eq("id", rowId);
  if (updateError) {
    warning = `${warning ? `${warning} ` : ""}Saved the student, but couldn't mark this row committed (${updateError.message}).`;
  }

  return { ok: true, studentId: student.id, warning };
}

function readEditedMapped(formData: FormData): MappedStudentRow {
  const mapped: MappedStudentRow = {};
  for (const field of STUDENT_TARGET_FIELDS) {
    const value = formData.get(field);
    if (value !== null) {
      mapped[field] = String(value);
    }
  }
  return mapped;
}

// One row, "approve" (with or without edits — an unedited approval and an
// edited one are the same operation: commit whatever is currently in the
// form). RLS gate: "students: staff insert" / "import_rows: staff update".
export async function approveRow(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can approve an import row.");
  }

  const batchId = String(formData.get("batch_id") ?? "");
  const rowId = String(formData.get("row_id") ?? "");
  if (!batchId || !rowId) {
    throw new Error("Missing batch or row id.");
  }

  const mapped = readEditedMapped(formData);
  const supabase = await createClient();
  const result = await commitOneRow(supabase, membership.schoolId, rowId, mapped);

  if (!result.ok) {
    redirectToReviewWithError(batchId, result.message);
  }
  if (result.warning) {
    redirectToReviewWithNotice(batchId, result.warning);
  }

  redirect(`/import/${batchId}/review`);
}

// Bulk-commits every row in the batch that came out of mapping with ZERO
// flags (status = 'mapped') — the "commit all clean rows" button. Each row
// commits independently (see commitOneRow's own doc comment on why this
// isn't one transaction); a single bad row (e.g. a genuine unique-index
// collision on re-run) is recorded on THAT row and does not stop the rest.
export async function commitAllClean(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can commit an import.");
  }

  const batchId = String(formData.get("batch_id") ?? "");
  if (!batchId) {
    throw new Error("Missing batch id.");
  }

  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("import_rows")
    .select("id, mapped")
    .eq("batch_id", batchId)
    .eq("status", "mapped")
    .returns<{ id: string; mapped: MappedStudentRow }[]>();

  let failures = 0;
  for (const row of rows ?? []) {
    const result = await commitOneRow(supabase, membership.schoolId, row.id, row.mapped ?? {});
    if (!result.ok) failures += 1;
  }

  if (failures > 0) {
    redirectToReviewWithError(
      batchId,
      `Committed the clean rows, but ${failures} couldn't be saved — check them individually below.`,
    );
  }

  redirect(`/import/${batchId}/review`);
}

// "Undo this import": soft-deletes every student this batch committed
// (deleted_at, same convention as every other delete in the app) and hard-
// deletes their external_id_map rows (that table has no deleted_at by
// design — a mapping is either correct or gone, never soft-deleted).
// import_rows.status is deliberately left as 'committed' — it IS
// historically true that this row committed a student; "is that student
// still active" is answered live via students.deleted_at, not a new status
// value (a 'reversed' status would need a migration to the CHECK
// constraint — explicitly out of scope for this slice).
export async function undoImport(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can undo an import.");
  }

  const batchId = String(formData.get("batch_id") ?? "");
  if (!batchId) {
    throw new Error("Missing batch id.");
  }

  const supabase = await createClient();
  const { data: committedRows } = await supabase
    .from("import_rows")
    .select("committed_entity_id")
    .eq("batch_id", batchId)
    .eq("status", "committed")
    .not("committed_entity_id", "is", null)
    .returns<{ committed_entity_id: string }[]>();

  const studentIds = (committedRows ?? []).map((r) => r.committed_entity_id);
  if (studentIds.length === 0) {
    redirect(`/import/${batchId}/review`);
  }

  const nowIso = new Date().toISOString();
  const { error: softDeleteError } = await supabase
    .from("students")
    .update({ deleted_at: nowIso })
    .in("id", studentIds)
    .eq("school_id", membership.schoolId);
  if (softDeleteError) {
    throw new Error(`Could not undo this import: ${softDeleteError.message}`);
  }

  const { error: mapDeleteError } = await supabase
    .from("external_id_map")
    .delete()
    .eq("entity_table", "students")
    .eq("school_id", membership.schoolId)
    .in("entity_id", studentIds);
  if (mapDeleteError) {
    throw new Error(
      `Undid the import (students are removed), but couldn't clean up their external-ID mappings: ${mapDeleteError.message}`,
    );
  }

  redirect(`/import/${batchId}/review`);
}
