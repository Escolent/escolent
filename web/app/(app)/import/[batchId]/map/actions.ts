"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import {
  checkRow,
  flagsToErrorText,
  REQUIRED_TARGET_FIELDS,
  STUDENT_TARGET_FIELDS,
  type DuplicateCandidate,
  type MappedStudentRow,
  type StudentTargetField,
} from "@/lib/import/confidence";
import {
  checkGuardianRow,
  guardianFlagsToErrorText,
  type GuardianDuplicateCandidate,
} from "@/lib/import/guardian-confidence";
import { GUARDIAN_REQUIRED_FIELDS, GUARDIAN_TARGET_FIELDS, type MappedGuardianRow } from "@/lib/import/guardian-fields";
import { buildMappedRow, buildMappedRowGeneric } from "@/lib/import/mapping";
import { fetchDuplicateCandidates } from "@/lib/import/students-context";
import { resolveStudentsForBatch } from "@/lib/import/guardian-resolution";

interface ImportRowRecord {
  id: string;
  raw: Record<string, string>;
}

function isStudentTargetField(value: string): value is StudentTargetField {
  return (STUDENT_TARGET_FIELDS as readonly string[]).includes(value);
}

function isGuardianTargetField(value: string): value is (typeof GUARDIAN_TARGET_FIELDS)[number] {
  return (GUARDIAN_TARGET_FIELDS as readonly string[]).includes(value);
}

function redirectToMapWithError(batchId: string, message: string): never {
  redirect(`/import/${batchId}/map?error=${encodeURIComponent(message)}`);
}

/** Parses the header_i / target_i pairs the map page rendered (indices, not
 * header text, in the form field NAME — a real CSV header can contain
 * characters awkward as an HTML `name` attribute, so header text only ever
 * travels as a hidden input's VALUE). Generic over which entity's field type
 * is valid, so both the student and guardian paths below share this parse
 * instead of duplicating it. */
function parseHeaderToTarget<TField extends string>(
  formData: FormData,
  isValidTarget: (value: string) => value is TField,
): { headerToTarget: Partial<Record<string, TField>>; chosenTargets: Set<TField> } {
  const headerToTarget: Partial<Record<string, TField>> = {};
  const chosenTargets = new Set<TField>();
  for (let i = 0; ; i++) {
    const header = formData.get(`header_${i}`);
    if (header === null) break;
    const target = String(formData.get(`target_${i}`) ?? "");
    if (target && isValidTarget(target)) {
      headerToTarget[String(header)] = target;
      chosenTargets.add(target);
    }
  }
  return { headerToTarget, chosenTargets };
}

async function submitStudentMapping(
  supabase: SupabaseClient,
  batchId: string,
  batchSourceSystem: string,
  schoolId: string,
  formData: FormData,
): Promise<void> {
  const { headerToTarget, chosenTargets } = parseHeaderToTarget(formData, isStudentTargetField);

  const missing = REQUIRED_TARGET_FIELDS.filter((f) => !chosenTargets.has(f));
  if (missing.length > 0) {
    redirectToMapWithError(
      batchId,
      `Map a column to each of: ${missing.join(", ")} before continuing — these can't be left blank on a student record.`,
    );
  }

  const { data: pendingRows } = await supabase
    .from("import_rows")
    .select("id, raw")
    .eq("batch_id", batchId)
    .eq("status", "pending")
    .returns<ImportRowRecord[]>();

  if (!pendingRows || pendingRows.length === 0) {
    redirect(`/import/${batchId}/review`);
  }

  // Build every row's initial mapped values FIRST — the possible-duplicate
  // check needs every row's (first_name, last_name, dob) as context for
  // every OTHER row, so this has to be a full pass before any confidence
  // check runs.
  const initialMapped: { id: string; mapped: MappedStudentRow }[] = pendingRows.map((row) => ({
    id: row.id,
    mapped: buildMappedRow(row.raw, headerToTarget, batchSourceSystem),
  }));

  const siblingCandidates: DuplicateCandidate[] = initialMapped.map(({ mapped }) => ({
    firstName: mapped.first_name ?? "",
    lastName: mapped.last_name ?? "",
    dob: mapped.dob ?? "",
  }));

  const existingStudents = await fetchDuplicateCandidates(supabase, schoolId);

  let quarantinedCount = 0;

  await Promise.all(
    initialMapped.map(async ({ id, mapped }, index) => {
      const siblings = siblingCandidates.filter((_, j) => j !== index);
      const result = checkRow(mapped, siblings, existingStudents);
      if (result.status === "quarantined") quarantinedCount += 1;

      const { error } = await supabase
        .from("import_rows")
        .update({
          target_table: "students",
          mapped: result.cleaned,
          confidence: result.confidence,
          status: result.status,
          error: flagsToErrorText(result.flags),
        })
        .eq("id", id);

      if (error) {
        throw new Error(`Could not save the mapping for one of the rows: ${error.message}`);
      }
    }),
  );

  await supabase.from("import_batches").update({ error_count: quarantinedCount }).eq("id", batchId);
  redirect(`/import/${batchId}/review`);
}

async function submitGuardianMapping(
  supabase: SupabaseClient,
  batchId: string,
  batchSourceSystem: string,
  schoolId: string,
  formData: FormData,
): Promise<void> {
  const { headerToTarget, chosenTargets } = parseHeaderToTarget(formData, isGuardianTargetField);

  const missing = GUARDIAN_REQUIRED_FIELDS.filter((f) => !chosenTargets.has(f));
  if (missing.length > 0) {
    redirectToMapWithError(
      batchId,
      `Map a column to each of: ${missing.join(", ")} before continuing — these can't be left blank on a guardian record.`,
    );
  }

  const { data: pendingRows } = await supabase
    .from("import_rows")
    .select("id, raw")
    .eq("batch_id", batchId)
    .eq("status", "pending")
    .returns<ImportRowRecord[]>();

  if (!pendingRows || pendingRows.length === 0) {
    redirect(`/import/${batchId}/review`);
  }

  // Same "build every row first" ordering as the student path — the
  // possible-duplicate-guardian check needs every row's (first_name,
  // last_name, external_id) as context for every OTHER row.
  const initialMapped: { id: string; mapped: MappedGuardianRow }[] = pendingRows.map((row) => {
    const built = buildMappedRowGeneric(row.raw, headerToTarget);
    if (!built.source_system || built.source_system.trim() === "") {
      built.source_system = batchSourceSystem;
    }
    return { id: row.id, mapped: built };
  });

  const siblingCandidates: GuardianDuplicateCandidate[] = initialMapped.map(({ mapped }) => ({
    firstName: mapped.first_name ?? "",
    lastName: mapped.last_name ?? "",
    externalId: mapped.external_id ?? "",
  }));

  // The genuinely new mechanism — resolve EVERY row's student_external_id
  // in ONE query (guardian-resolution.ts), not one query per row.
  const studentExternalIds = initialMapped.map(({ mapped }) => mapped.student_external_id ?? "");
  const resolutions = await resolveStudentsForBatch(supabase, schoolId, studentExternalIds);

  let quarantinedCount = 0;

  await Promise.all(
    initialMapped.map(async ({ id, mapped }, index) => {
      const siblings = siblingCandidates.filter((_, j) => j !== index);
      const studentExternalId = (mapped.student_external_id ?? "").trim();
      const studentResolution = studentExternalId ? (resolutions.get(studentExternalId) ?? null) : null;

      const result = checkGuardianRow(mapped, { siblings, studentResolution });
      if (result.status === "quarantined") quarantinedCount += 1;

      const { error } = await supabase
        .from("import_rows")
        .update({
          target_table: "guardians",
          mapped: result.cleaned,
          confidence: result.confidence,
          status: result.status,
          error: guardianFlagsToErrorText(result.flags),
        })
        .eq("id", id);

      if (error) {
        throw new Error(`Could not save the mapping for one of the rows: ${error.message}`);
      }
    }),
  );

  await supabase.from("import_batches").update({ error_count: quarantinedCount }).eq("id", batchId);
  redirect(`/import/${batchId}/review`);
}

// Step 2 of the import flow. Reads the header -> target-field choices the
// human just made, builds `mapped` for every still-`pending` row in this
// batch, runs the (zero-AI-spend, pure-rule) confidence engine over each
// one, and writes `mapped` / `confidence` / `status` / `error` back — this
// is the ONLY place those four columns are ever set. `students`/`guardians`
// themselves are never touched here; that only happens after a human
// reviews (see review/actions.ts). RLS: "import_rows: staff select/update"
// — is_school_staff — same as every other write in this app.
//
// Dispatches on the batch's `entity_type` (chosen once, at upload time —
// see import/actions.ts) to the student or guardian pipeline. The two share
// the same SHAPE (parse -> build every row -> gather cross-row context ->
// run the pure confidence check -> write back) but genuinely different
// context-gathering (existing students for dedup vs. resolved students for
// linking) and a different confidence engine, so they are two functions
// sharing helpers, not one function with an entity-type flag threaded
// through every line.
export async function submitMapping(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can map an import.");
  }

  const batchId = String(formData.get("batch_id") ?? "");
  if (!batchId) {
    throw new Error("Missing batch id.");
  }

  const supabase = await createClient();

  const { data: batch } = await supabase
    .from("import_batches")
    .select("id, source_system, entity_type")
    .eq("id", batchId)
    .maybeSingle<{ id: string; source_system: string; entity_type: "students" | "guardians" }>();
  if (!batch) {
    throw new Error("That import wasn't found (or isn't in your school).");
  }

  if (batch.entity_type === "guardians") {
    await submitGuardianMapping(supabase, batchId, batch.source_system, membership.schoolId, formData);
  } else {
    await submitStudentMapping(supabase, batchId, batch.source_system, membership.schoolId, formData);
  }
}
