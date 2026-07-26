"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { STUDENT_TARGET_FIELDS, type MappedStudentRow } from "@/lib/import/confidence";
import { GUARDIAN_TARGET_FIELDS, type MappedGuardianRow } from "@/lib/import/guardian-fields";
import { toNullable } from "@/lib/import/mapping";
import { resolveOneStudent } from "@/lib/import/guardian-resolution";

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
function describeStudentInsertError(error: PostgrestLikeError): string {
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

// Guardian counterpart of describeStudentInsertError — guardians has no
// CHECK constraint (no enrollment_status equivalent), but does now have its
// own unique business-key index (20260726090000_guardian_import_slice.sql),
// so 23505 is a real, reachable case here too.
function describeGuardianInsertError(error: PostgrestLikeError): string {
  if (error.code === "23505") {
    return "Already imported — a guardian with this source system + external ID already exists, so this row was skipped rather than duplicated.";
  }
  if (error.code === "23502") {
    return "A required field was empty when we tried to save this guardian.";
  }
  return `Could not save this guardian: ${error.message}`;
}

type CommitOutcome = { ok: true; entityId: string; warning?: string } | { ok: false; message: string };

/**
 * Commits ONE `students` row. This is the ORIGINAL commitOneRow, renamed and
 * unchanged in behavior — see its own inline comments for the atomic-claim
 * race fix and the non-transactional-by-design tradeoff, both still exactly
 * as true here as before this file gained a guardian counterpart.
 */
async function commitStudentRow(
  supabase: SupabaseClient,
  schoolId: string,
  rowId: string,
  mapped: MappedStudentRow,
): Promise<CommitOutcome> {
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
    const message = describeStudentInsertError(insertError ?? { message: "unknown error" });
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

  const { error: updateError } = await supabase
    .from("import_rows")
    .update({ committed_entity_id: student.id, mapped, error: null })
    .eq("id", rowId);
  if (updateError) {
    warning = `${warning ? `${warning} ` : ""}Saved the student, but couldn't mark this row committed (${updateError.message}).`;
  }

  return { ok: true, entityId: student.id, warning };
}

/**
 * Commits ONE `guardians` row + its `student_guardians` link — the guardian
 * slice's counterpart to commitStudentRow, sharing its atomic-claim guard
 * and non-transactional + friendly-warning discipline, plus two steps the
 * student path never needs:
 *
 * 1. GUARDIAN SELF-DEDUP — this CSV's granularity is one row per
 *    guardian-student link (approved plan), so a household guardian with
 *    two children appears as two rows sharing the same `external_id`. The
 *    FIRST of those rows creates the guardian; every later row (here, or in
 *    a later re-import) must find and REUSE that same guardian_id via
 *    external_id_map, not create a second guardian record for the same
 *    person.
 * 2. AUTHORITATIVE STUDENT RE-RESOLUTION — the mapping step's resolution
 *    (guardian-resolution.ts, run once for the whole batch) is a snapshot;
 *    by the time a human actually approves/commits this row, the student
 *    set could have changed (e.g. that student's import was undone in the
 *    meantime). Re-resolving here, on the current data, is what the
 *    composite FK on `student_guardians` actually needs to succeed — a
 *    stale resolution would either fail the INSERT or (worse, if the
 *    external_id was since reused) silently link the WRONG student.
 */
async function commitGuardianRow(
  supabase: SupabaseClient,
  schoolId: string,
  rowId: string,
  mapped: MappedGuardianRow,
): Promise<CommitOutcome> {
  const firstName = (mapped.first_name ?? "").trim();
  const lastName = (mapped.last_name ?? "").trim();
  const studentExternalId = (mapped.student_external_id ?? "").trim();
  if (!firstName || !lastName) {
    return { ok: false, message: "First and last name are both required — edit this row before approving it." };
  }
  if (!studentExternalId) {
    return { ok: false, message: "This row has no student ID to link to — edit this row before approving it." };
  }

  // Atomic claim — identical pattern to commitStudentRow (see its doc
  // comment for the double-click race this closes).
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

  // Re-resolve the student AUTHORITATIVELY (see doc comment above) — never
  // trust a value computed at mapping time.
  const resolution = await resolveOneStudent(supabase, schoolId, studentExternalId);
  if (resolution.status !== "resolved") {
    const message =
      resolution.status === "ambiguous"
        ? `More than one student matches external ID "${studentExternalId}" — this needs a human to disambiguate.`
        : `No student with external ID "${studentExternalId}" has been imported yet — import the student first, or fix this row's student ID.`;
    await supabase.from("import_rows").update({ status: current.status, error: message }).eq("id", rowId);
    return { ok: false, message };
  }
  const studentId = resolution.studentId;

  // Guardian self-dedup (see doc comment above).
  const guardianExternalId = toNullable(mapped.external_id);
  let guardianId: string | null = null;
  if (guardianExternalId !== null) {
    const { data: existingGuardianMap } = await supabase
      .from("external_id_map")
      .select("entity_id")
      .eq("school_id", schoolId)
      .eq("entity_table", "guardians")
      .eq("external_id", guardianExternalId)
      .maybeSingle<{ entity_id: string }>();
    guardianId = existingGuardianMap?.entity_id ?? null;
  }

  let warning: string | undefined;

  if (!guardianId) {
    const { data: guardian, error: insertError } = await supabase
      .from("guardians")
      .insert({
        school_id: schoolId,
        first_name: firstName,
        last_name: lastName,
        email: toNullable(mapped.email),
        phone: toNullable(mapped.phone),
        external_id: guardianExternalId,
        source_system: toNullable(mapped.source_system),
      })
      .select("id")
      .single<{ id: string }>();

    if (insertError || !guardian) {
      const message = describeGuardianInsertError(insertError ?? { message: "unknown error" });
      // Release the claim, restoring the row's PRIOR status — same
      // reasoning as commitStudentRow's own release-on-failure.
      await supabase.from("import_rows").update({ status: current.status, error: message }).eq("id", rowId);
      return { ok: false, message };
    }
    guardianId = guardian.id;

    if (guardianExternalId !== null) {
      const { error: mapError } = await supabase.from("external_id_map").insert({
        school_id: schoolId,
        entity_table: "guardians",
        entity_id: guardianId,
        source_system: toNullable(mapped.source_system) ?? "unknown",
        external_id: guardianExternalId,
      });
      if (mapError) {
        warning = `Saved the guardian, but couldn't record the external-ID mapping (${mapError.message}).`;
      }
    }
  }

  // Link student <-> guardian. Deliberately check-then-insert rather than
  // `.upsert()`: the partial unique index on (student_id, guardian_id)
  // WHERE deleted_at IS NULL cannot be used as a plain ON CONFLICT target
  // (Postgres requires the same predicate on the conflict clause, which
  // supabase-js's upsert() has no way to express) — an explicit check is
  // simpler than fighting that mismatch, and gives an idempotent no-op on a
  // repeat commit/re-import exactly like the unique index would have.
  const isPrimary = (mapped.is_primary ?? "").trim().toLowerCase() === "true";
  const { data: existingLink } = await supabase
    .from("student_guardians")
    .select("id")
    .eq("school_id", schoolId)
    .eq("student_id", studentId)
    .eq("guardian_id", guardianId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string }>();

  if (!existingLink) {
    const { error: linkError } = await supabase.from("student_guardians").insert({
      school_id: schoolId,
      student_id: studentId,
      guardian_id: guardianId,
      relationship: toNullable(mapped.relationship),
      is_primary: isPrimary,
    });
    if (linkError) {
      warning = `${warning ? `${warning} ` : ""}Saved the guardian, but couldn't link them to the student: ${linkError.message}`;
    }
  }

  const { error: updateError } = await supabase
    .from("import_rows")
    .update({ committed_entity_id: guardianId, mapped, error: null })
    .eq("id", rowId);
  if (updateError) {
    warning = `${warning ? `${warning} ` : ""}Saved the guardian, but couldn't mark this row committed (${updateError.message}).`;
  }

  return { ok: true, entityId: guardianId, warning };
}

/** Dispatches on `target_table` — 'guardians' goes through commitGuardianRow,
 * everything else (including legacy rows with no target_table at all)
 * through commitStudentRow, preserving today's only behavior for anyone
 * mid-import when this slice ships. */
async function commitOneRow(
  supabase: SupabaseClient,
  schoolId: string,
  rowId: string,
  targetTable: string | null,
  mapped: MappedStudentRow | MappedGuardianRow,
): Promise<CommitOutcome> {
  if (targetTable === "guardians") {
    return commitGuardianRow(supabase, schoolId, rowId, mapped as MappedGuardianRow);
  }
  return commitStudentRow(supabase, schoolId, rowId, mapped as MappedStudentRow);
}

function readEditedMapped(formData: FormData, targetTable: string | null): Record<string, string> {
  const fields: readonly string[] = targetTable === "guardians" ? GUARDIAN_TARGET_FIELDS : STUDENT_TARGET_FIELDS;
  const mapped: Record<string, string> = {};
  for (const field of fields) {
    const value = formData.get(field);
    if (value !== null) {
      mapped[field] = String(value);
    }
  }
  return mapped;
}

// One row, "approve" (with or without edits — an unedited approval and an
// edited one are the same operation: commit whatever is currently in the
// form). RLS gate: "students: staff insert" / "guardians: staff insert" /
// "student_guardians: staff insert only" / "import_rows: staff update".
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

  const supabase = await createClient();

  const { data: rowMeta } = await supabase
    .from("import_rows")
    .select("target_table")
    .eq("id", rowId)
    .maybeSingle<{ target_table: string | null }>();

  const mapped = readEditedMapped(formData, rowMeta?.target_table ?? null);
  const result = await commitOneRow(supabase, membership.schoolId, rowId, rowMeta?.target_table ?? null, mapped);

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
// commits independently (see commitStudentRow's own doc comment on why this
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
    .select("id, mapped, target_table")
    .eq("batch_id", batchId)
    .eq("status", "mapped")
    .returns<{ id: string; mapped: MappedStudentRow | MappedGuardianRow; target_table: string | null }[]>();

  let failures = 0;
  for (const row of rows ?? []) {
    const result = await commitOneRow(supabase, membership.schoolId, row.id, row.target_table, row.mapped ?? {});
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

/**
 * Reverses every guardian this batch committed — undoImport's guardian
 * counterpart. Two things the student undo never has to consider:
 *
 * 1. The link this row created must be found again to be removed. Nothing
 *    on `import_rows` stores WHICH student a guardian row linked to
 *    (`committed_entity_id` holds the GUARDIAN's id, not the link) — this
 *    re-resolves the same `student_external_id` from the row's own `mapped`
 *    JSON through the exact same external_id_map lookup the commit used, so
 *    no new column is needed to make undo possible.
 * 2. A guardian record must NOT be deleted just because THIS batch's link
 *    to it is gone. Guardian self-dedup (commitGuardianRow) means the SAME
 *    guardian row can be shared by an earlier batch (a sibling imported
 *    separately). Only when removing this batch's link leaves the guardian
 *    with NO remaining active links anywhere does the guardian record (and
 *    its external_id_map row) actually get removed.
 *
 * KNOWN LIMITATION (documented, not silently accepted): re-resolving via
 * external_id_map (point 1) depends on the linked student's external_id_map
 * row still existing. If a school undoes the STUDENT batch FIRST and the
 * GUARDIAN batch SECOND — the reverse of the documented import order,
 * students-before-guardians — the student's external_id_map row is already
 * gone (undoImport's student path hard-deletes it), so this can no longer
 * find and soft-delete that specific student_guardians link. The student
 * itself is unaffected (students are soft-deleted, not hard-deleted, so the
 * link's student_id still resolves fine) — only this particular link
 * becomes unreachable by THIS lookup path, and is left as an orphaned
 * active row rather than removed. Fixing this fully would mean storing the
 * resolved student_id on the row at commit time instead of re-resolving it
 * — a real schema change the approved plan deliberately scoped out in favor
 * of authoritative re-resolution; flagged here for whoever picks this back
 * up, not hidden.
 */
async function undoGuardianBatch(supabase: SupabaseClient, schoolId: string, batchId: string): Promise<void> {
  const { data: committedRows } = await supabase
    .from("import_rows")
    .select("committed_entity_id, mapped")
    .eq("batch_id", batchId)
    .eq("status", "committed")
    .not("committed_entity_id", "is", null)
    .returns<{ committed_entity_id: string; mapped: MappedGuardianRow | null }[]>();

  const rows = committedRows ?? [];
  if (rows.length === 0) return;

  const nowIso = new Date().toISOString();

  for (const row of rows) {
    const guardianId = row.committed_entity_id;
    const studentExternalId = (row.mapped?.student_external_id ?? "").trim();

    if (studentExternalId) {
      const { data: mapRow } = await supabase
        .from("external_id_map")
        .select("entity_id")
        .eq("school_id", schoolId)
        .eq("entity_table", "students")
        .eq("external_id", studentExternalId)
        .maybeSingle<{ entity_id: string }>();

      if (mapRow) {
        await supabase
          .from("student_guardians")
          .update({ deleted_at: nowIso })
          .eq("school_id", schoolId)
          .eq("student_id", mapRow.entity_id)
          .eq("guardian_id", guardianId)
          .is("deleted_at", null);
      }
    }

    const { count: remainingLinks } = await supabase
      .from("student_guardians")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("guardian_id", guardianId)
      .is("deleted_at", null);

    // Only this batch's OWN link removal could have just zeroed this out —
    // if any other batch's link to this guardian survives, leave the
    // guardian record and its external_id_map entry alone.
    if (!remainingLinks) {
      await supabase.from("guardians").update({ deleted_at: nowIso }).eq("id", guardianId).eq("school_id", schoolId);
      await supabase
        .from("external_id_map")
        .delete()
        .eq("entity_table", "guardians")
        .eq("school_id", schoolId)
        .eq("entity_id", guardianId);
    }
  }
}

// "Undo this import": reverses every real row this batch committed. Student
// batches: soft-deletes every student this batch committed and hard-deletes
// their external_id_map rows (that table has no deleted_at by design — a
// mapping is either correct or gone, never soft-deleted). Guardian batches:
// see undoGuardianBatch above. import_rows.status is deliberately left as
// 'committed' either way — it IS historically true that this row committed
// something; "is that record still active" is answered live via the
// record's own deleted_at, not a new status value (a 'reversed' status
// would need a migration to the CHECK constraint — out of scope here, same
// as the student-only version of this action already noted).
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

  const { data: batch } = await supabase
    .from("import_batches")
    .select("entity_type")
    .eq("id", batchId)
    .maybeSingle<{ entity_type: "students" | "guardians" }>();

  if (batch?.entity_type === "guardians") {
    await undoGuardianBatch(supabase, membership.schoolId, batchId);
    redirect(`/import/${batchId}/review`);
  }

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
