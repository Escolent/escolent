// Escolent migration agent — the guardian slice's one genuinely new
// mechanism: resolving a guardian CSV row to an already-imported STUDENT.
// The students-only pipeline never has to resolve one entity against
// another; a guardian is only useful once linked via `student_guardians`,
// whose composite FKs require an already-resolved, same-school student_id.
//
// Resolution key (Architect decision, see the approved plan): read
// `external_id_map` where entity_table = 'students' — the purpose-built
// generic migration mapping table, not a direct `students.external_id`
// lookup. This file is that table's FIRST READ PATH — every existing usage
// elsewhere in the app only ever writes or deletes it (see
// review/actions.ts's commitStudentRow/undoImport). Building the read path
// here, rather than reading `students` directly, is deliberate: a future
// staff/class/enrolment import slice facing the exact same "resolve my row
// to an already-imported X" problem gets a working, tested read path to
// call, not a fourth bespoke lookup.
//
// This goes through the caller's own session client (RLS: "external_id_map:
// staff select", is_school_staff) — same as every other read in this app.
// No service-role, no bypass.
import type { SupabaseClient } from "@supabase/supabase-js";

export type StudentResolution =
  | { status: "resolved"; studentId: string }
  | { status: "not_found" }
  | { status: "ambiguous" };

interface ExternalIdMapRow {
  external_id: string;
  entity_id: string;
}

/**
 * Resolves a batch's worth of guardian rows' `student_external_id` values to
 * internal `students.id`s in ONE query (the bulk-context pattern
 * students-context.ts's `fetchDuplicateCandidates` already uses for the
 * students pipeline's own duplicate check — same shape, reused here for a
 * different purpose).
 *
 * Deliberately resolves by `(school_id, entity_table='students',
 * external_id)` ONLY — NOT also filtering by source_system, even though
 * `external_id_map`'s own unique index is `(school_id, source_system,
 * entity_table, external_id)`. A guardian CSV row's `source_system` column
 * (if mapped at all) describes where the GUARDIAN record came from, which is
 * not necessarily the same upstream system the linked STUDENT was originally
 * imported from — so requiring them to match would silently miss real,
 * resolvable students. The tradeoff this accepts: if a school's students
 * were imported from two different source systems that happen to produce
 * the exact same external_id STRING for two different students, this
 * resolves as "ambiguous" rather than picking one. In practice this repo's
 * own synthetic generator gives every source system a visually distinct
 * external_id FORMAT (BP000123 / PAPER-0123 / LEG000123 / XL-ROW123 /
 * MER-000123), making a real collision very unlikely — but "ambiguous" (not
 * a silent wrong guess) is the honest, safe answer if it ever happens.
 *
 * Never throws: a query failure resolves EVERY requested id to "not_found"
 * rather than letting an error be mistaken for "this guardian's student
 * doesn't exist" or, worse, letting a row commit unresolved. The caller
 * (guardian-confidence.ts's checkGuardianRow, and review/actions.ts's
 * commitGuardianRow re-resolving at commit time) always quarantines/blocks
 * anything that isn't `resolved`.
 */
export async function resolveStudentsForBatch(
  supabase: SupabaseClient,
  schoolId: string,
  studentExternalIds: string[],
): Promise<Map<string, StudentResolution>> {
  const uniqueIds = [...new Set(studentExternalIds.map((id) => id.trim()).filter((id) => id !== ""))];
  const result = new Map<string, StudentResolution>();
  if (uniqueIds.length === 0) return result;

  const { data, error } = await supabase
    .from("external_id_map")
    .select("external_id, entity_id")
    .eq("school_id", schoolId)
    .eq("entity_table", "students")
    .in("external_id", uniqueIds)
    .returns<ExternalIdMapRow[]>();

  if (error) {
    for (const id of uniqueIds) result.set(id, { status: "not_found" });
    return result;
  }

  const matchesByExternalId = new Map<string, string[]>();
  for (const row of data ?? []) {
    const list = matchesByExternalId.get(row.external_id) ?? [];
    list.push(row.entity_id);
    matchesByExternalId.set(row.external_id, list);
  }

  for (const id of uniqueIds) {
    const matches = matchesByExternalId.get(id);
    if (!matches || matches.length === 0) {
      result.set(id, { status: "not_found" });
    } else if (matches.length > 1) {
      result.set(id, { status: "ambiguous" });
    } else {
      result.set(id, { status: "resolved", studentId: matches[0] });
    }
  }

  return result;
}

/** Resolves a SINGLE student_external_id — a thin wrapper over the bulk
 * function above, used at commit time (review/actions.ts's
 * commitGuardianRow) where re-resolving authoritatively for one row (rather
 * than trusting whatever the mapping step saw) matters more than batching
 * many lookups into one query. */
export async function resolveOneStudent(
  supabase: SupabaseClient,
  schoolId: string,
  studentExternalId: string,
): Promise<StudentResolution> {
  const result = await resolveStudentsForBatch(supabase, schoolId, [studentExternalId]);
  return result.get(studentExternalId.trim()) ?? { status: "not_found" };
}
