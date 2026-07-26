"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { csvRowsToObjects, parseCsv } from "@/lib/import/csv";

// A single PostgREST insert request is fine at this scale, but chunking
// keeps this action correct for a school many times the demo file's size
// (517 rows) without ever needing to think about it again.
const INSERT_CHUNK_SIZE = 200;

// Stay comfortably under next.config.ts's `experimental.serverActions.
// bodySizeLimit` (10mb) — that ceiling applies to the whole raw HTTP
// request body, including multipart boundaries/headers, so this leaves
// real headroom rather than failing right at the edge. A file over this
// gets OUR friendly message; a file that somehow still exceeds the
// framework's own cap gets Next's generic rejection instead, which is why
// this number stays well below it, not equal to it.
const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8mb

function redirectWithError(message: string): never {
  redirect(`/import?error=${encodeURIComponent(message)}`);
}

function isEntityType(value: string): value is "students" | "guardians" {
  return value === "students" || value === "guardians";
}

// Step 1 of the import flow. INSERT into `import_batches` + `import_rows`
// (RLS policies "import_batches: staff insert" / "import_rows: staff
// insert" — both is_school_staff on the row's own school_id, exactly like
// every other write in this app). This action does NOT touch `students` or
// `guardians` at all — nothing here is trusted enough to write to the
// record yet; that only happens after a human maps and reviews (see map/
// and review/).
//
// `entity_type` (chosen once, here, at upload time — see import_batches'
// migration comment) decides what the WHOLE batch is for. Every row gets
// `target_table` set to the same value immediately, before mapping even
// starts: unlike the student-only pipeline this slice extends, the guardian
// map screen needs to know its candidate field list (GUARDIAN_TARGET_FIELDS,
// not STUDENT_TARGET_FIELDS) before a human has mapped a single column.
export async function createImportBatch(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can import records.");
  }

  const sourceSystem = String(formData.get("source_system") ?? "").trim();
  const entityTypeRaw = String(formData.get("entity_type") ?? "students");
  const entityType = isEntityType(entityTypeRaw) ? entityTypeRaw : "students";
  const file = formData.get("file");

  if (!sourceSystem) {
    redirectWithError('Give this import a source name (e.g. "legacy SIS export") before uploading.');
  }
  if (!(file instanceof File) || file.size === 0) {
    redirectWithError("Choose a CSV file to upload.");
  }
  if ((file as File).size > MAX_FILE_SIZE_BYTES) {
    redirectWithError(
      `That file is too large (${((file as File).size / (1024 * 1024)).toFixed(1)}MB) — split it into smaller ` +
        `files and import them one at a time, or contact support@escolent.com for a large export.`,
    );
  }

  // Server Actions accept a real File in FormData natively in Next.js 16 —
  // File extends Blob, so .text() is the standard Web API, nothing
  // Next-specific about this line (verified against
  // node_modules/next/dist/docs/01-app/02-guides/forms.md before writing
  // this — a plain <input type="file"> posts a File, no extra config).
  const text = await file.text();
  const { headers, rows } = parseCsv(text);

  if (headers.length === 0 || rows.length === 0) {
    redirectWithError("That file doesn't look like a CSV with a header row and at least one data row.");
  }

  const objects = csvRowsToObjects(headers, rows);
  const supabase = await createClient();

  const { data: batch, error: batchError } = await supabase
    .from("import_batches")
    .insert({
      school_id: membership.schoolId,
      source_system: sourceSystem,
      entity_type: entityType,
      status: "processing",
      row_count: objects.length,
      created_by: membership.userId,
    })
    .select("id")
    .single<{ id: string }>();

  if (batchError || !batch) {
    throw new Error(`Could not start the import: ${batchError?.message ?? "unknown error"}`);
  }

  const rowsToInsert = objects.map((raw, index) => ({
    school_id: membership.schoolId,
    batch_id: batch.id,
    source_row_number: index + 1,
    raw,
    target_table: entityType,
    status: "pending" as const,
  }));

  for (let i = 0; i < rowsToInsert.length; i += INSERT_CHUNK_SIZE) {
    const chunk = rowsToInsert.slice(i, i + INSERT_CHUNK_SIZE);
    const { error: rowsError } = await supabase.from("import_rows").insert(chunk);
    if (rowsError) {
      // The batch row itself is left behind, deliberately — it's an honest
      // (if incomplete) record of "an import was attempted here", visible
      // and re-triable, not a silently vanished failure.
      throw new Error(`Saved the import, but could not save its rows: ${rowsError.message}`);
    }
  }

  redirect(`/import/${batch.id}/map`);
}
