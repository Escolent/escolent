"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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
import { buildMappedRow } from "@/lib/import/mapping";
import { fetchDuplicateCandidates } from "@/lib/import/students-context";

interface ImportRowRecord {
  id: string;
  raw: Record<string, string>;
}

function isStudentTargetField(value: string): value is StudentTargetField {
  return (STUDENT_TARGET_FIELDS as readonly string[]).includes(value);
}

function redirectToMapWithError(batchId: string, message: string): never {
  redirect(`/import/${batchId}/map?error=${encodeURIComponent(message)}`);
}

// Step 2 of the import flow. Reads the header -> target-field choices the
// human just made, builds `mapped` for every still-`pending` row in this
// batch, runs the (zero-AI-spend, pure-rule) confidence engine over each
// one, and writes `mapped` / `confidence` / `status` / `error` back — this
// is the ONLY place those four columns are ever set. `students` itself is
// never touched here; that only happens after a human reviews (see
// review/actions.ts). RLS: "import_rows: staff select/update" —
// is_school_staff — same as every other write in this app.
export async function submitMapping(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can map an import.");
  }

  const batchId = String(formData.get("batch_id") ?? "");
  if (!batchId) {
    throw new Error("Missing batch id.");
  }

  // Parse the header_i / target_i pairs the map page rendered (indices,
  // not header text, in the form field NAME — see the page for why: a
  // real CSV header can contain characters that are awkward as an HTML
  // `name` attribute, so the header text itself only ever travels as a
  // hidden input's VALUE, never as part of a field name).
  const headerToTarget: Partial<Record<string, StudentTargetField>> = {};
  const chosenTargets = new Set<StudentTargetField>();
  for (let i = 0; ; i++) {
    const header = formData.get(`header_${i}`);
    if (header === null) break;
    const target = String(formData.get(`target_${i}`) ?? "");
    if (target && isStudentTargetField(target)) {
      headerToTarget[String(header)] = target;
      chosenTargets.add(target);
    }
  }

  const missing = REQUIRED_TARGET_FIELDS.filter((f) => !chosenTargets.has(f));
  if (missing.length > 0) {
    redirectToMapWithError(
      batchId,
      `Map a column to each of: ${missing.join(", ")} before continuing — these can't be left blank on a student record.`,
    );
  }

  const supabase = await createClient();

  const { data: batch } = await supabase
    .from("import_batches")
    .select("id, source_system")
    .eq("id", batchId)
    .maybeSingle<{ id: string; source_system: string }>();
  if (!batch) {
    throw new Error("That import wasn't found (or isn't in your school).");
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
    mapped: buildMappedRow(row.raw, headerToTarget, batch.source_system),
  }));

  const siblingCandidates: DuplicateCandidate[] = initialMapped.map(({ mapped }) => ({
    firstName: mapped.first_name ?? "",
    lastName: mapped.last_name ?? "",
    dob: mapped.dob ?? "",
  }));

  const existingStudents = await fetchDuplicateCandidates(supabase, membership.schoolId);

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

  // Best-effort convenience field (`import_batches.error_count`) — not load-
  // bearing for anything downstream (the review page counts live from
  // import_rows itself), just a cheap, honest snapshot of "how many rows
  // needed a human" from this mapping pass.
  await supabase.from("import_batches").update({ error_count: quarantinedCount }).eq("id", batchId);

  redirect(`/import/${batchId}/review`);
}
