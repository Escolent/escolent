import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { BUTTON_DESTRUCTIVE, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_STATIC, INPUT_BASE, SELECT_BASE } from "@/lib/styles";
import { Alert } from "@/components/ui/alert";
import { getOnboardingState } from "@/lib/onboarding/state";
import { continueFromImport } from "@/app/(app)/onboarding/actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { List, ListRow } from "@/components/ui/list";
import { BlockingNotice, ConfidenceFlagRow } from "@/components/ui/suggestion";
import {
  checkRow,
  STUDENT_TARGET_FIELDS,
  type ConfidenceFlag,
  type DuplicateCandidate,
  type MappedStudentRow,
} from "@/lib/import/confidence";
import {
  checkGuardianRow,
  type GuardianConfidenceFlag,
  type GuardianDuplicateCandidate,
} from "@/lib/import/guardian-confidence";
import { GUARDIAN_TARGET_FIELDS, type MappedGuardianRow } from "@/lib/import/guardian-fields";
import { FIELD_LABELS, FLAG_CATEGORY_LABELS, GUARDIAN_FIELD_LABELS } from "@/lib/import/field-labels";
import { fetchDuplicateCandidates } from "@/lib/import/students-context";
import { resolveStudentsForBatch } from "@/lib/import/guardian-resolution";
import { approveRow, commitAllClean, undoImport } from "./actions";

const ENROLLMENT_STATUS_OPTIONS = ["applicant", "enrolled", "withdrawn", "alumnus"] as const;

interface BatchRow {
  id: string;
  source_system: string;
  row_count: number | null;
  entity_type: "students" | "guardians";
}

interface ImportRowFull {
  id: string;
  source_row_number: number | null;
  raw: Record<string, string>;
  mapped: Record<string, string> | null;
  status: "pending" | "mapped" | "quarantined" | "committed";
  confidence: number | null;
  error: string | null;
  committed_entity_id: string | null;
}

/** Common shape both entities' recomputed rows reduce to, so the shared
 * partition/render logic below doesn't need to know which entity it's
 * looking at. */
interface RecomputedRow {
  row: ImportRowFull;
  flags: (ConfidenceFlag | GuardianConfidenceFlag)[];
  cleaned: Record<string, string>;
  status: "mapped" | "quarantined";
}

function FieldInput({
  field,
  value,
  isGuardianBatch,
}: {
  field: string;
  value: string;
  isGuardianBatch: boolean;
}) {
  if (!isGuardianBatch && field === "enrollment_status") {
    return (
      <select
        name={field}
        defaultValue={ENROLLMENT_STATUS_OPTIONS.includes(value as (typeof ENROLLMENT_STATUS_OPTIONS)[number]) ? value : ""}
        className={SELECT_BASE}
      >
        <option value="" disabled>
          Choose…
        </option>
        {ENROLLMENT_STATUS_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  }
  if (isGuardianBatch && field === "is_primary") {
    return (
      <select
        name={field}
        defaultValue={value.trim().toLowerCase() === "true" ? "true" : "false"}
        className={SELECT_BASE}
      >
        <option value="false">No</option>
        <option value="true">Yes</option>
      </select>
    );
  }
  return (
    <input
      name={field}
      defaultValue={value}
      type={!isGuardianBatch && (field === "dob" || field === "admission_date") ? "date" : "text"}
      className={INPUT_BASE}
    />
  );
}

export default async function ReviewImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { batchId } = await params;
  const { error, notice } = await searchParams;
  const canWrite = isStaffRole(membership.role);

  const supabase = await createClient();

  const { data: batch } = await supabase
    .from("import_batches")
    .select("id, source_system, row_count, entity_type")
    .eq("id", batchId)
    .maybeSingle<BatchRow>();

  if (!batch) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">
          That import wasn&apos;t found (or isn&apos;t in your school).{" "}
          <Link href="/import" className="text-accent underline">
            Back to imports
          </Link>
        </p>
      </div>
    );
  }

  const isGuardianBatch = batch.entity_type === "guardians";
  const targetFields: readonly string[] = isGuardianBatch ? GUARDIAN_TARGET_FIELDS : STUDENT_TARGET_FIELDS;
  const fieldLabels: Record<string, string> = isGuardianBatch ? GUARDIAN_FIELD_LABELS : FIELD_LABELS;

  // The onboarding-continuation signpost — the import flow is deliberately
  // decoupled from onboarding_state (see onboarding/actions.ts's
  // continueFromImport comment), so this page never writes to that table.
  // It only READS it, to notice a school that's mid-import-fork and now has
  // real committed students, and point them at the real next step instead of
  // the dead end this used to be (see the plan's Stage-7 trace). Shown
  // regardless of THIS batch's entity_type — a guardian batch committed
  // after an earlier student batch should still surface it.
  let showContinueSetup = false;
  const onboarding = await getOnboardingState(supabase, membership.schoolId, membership.userId);
  if (onboarding?.choices?.fork === "import" && !onboarding.completedAt) {
    const { count: studentCount } = await supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null);
    showContinueSetup = (studentCount ?? 0) > 0;
  }

  const { data: rows } = await supabase
    .from("import_rows")
    .select("id, source_row_number, raw, mapped, status, confidence, error, committed_entity_id")
    .eq("batch_id", batchId)
    .order("source_row_number", { ascending: true })
    .returns<ImportRowFull[]>();

  const allRows = rows ?? [];

  if (allRows.some((r) => r.status === "pending")) {
    redirect(`/import/${batchId}/map`);
  }

  // Recomputed live from each row's CURRENT `mapped` value (not the
  // possibly-stale `error` text stored at mapping time) -- this is what
  // makes the summary and per-row flag list correct even after a human
  // edits a value here: fix the ALL CAPS name, the casing flag disappears
  // from this render without needing a second mapping pass.
  const categoryCounts: Record<string, number> = {};
  let recomputed: RecomputedRow[];

  if (isGuardianBatch) {
    const mappedRows = allRows.map((r) => (r.mapped ?? {}) as MappedGuardianRow);
    const siblingCandidates: GuardianDuplicateCandidate[] = mappedRows.map((mapped) => ({
      firstName: mapped.first_name ?? "",
      lastName: mapped.last_name ?? "",
      externalId: mapped.external_id ?? "",
    }));
    const studentExternalIds = mappedRows.map((mapped) => mapped.student_external_id ?? "");
    const resolutions = await resolveStudentsForBatch(supabase, membership.schoolId, studentExternalIds);

    recomputed = allRows.map((row, index) => {
      const mapped = mappedRows[index];
      const siblings = siblingCandidates.filter((_, j) => j !== index);
      const studentExternalId = (mapped.student_external_id ?? "").trim();
      const studentResolution = studentExternalId ? (resolutions.get(studentExternalId) ?? null) : null;
      const result = checkGuardianRow(mapped, { siblings, studentResolution });
      for (const f of result.flags) {
        categoryCounts[f.category] = (categoryCounts[f.category] ?? 0) + 1;
      }
      return { row, flags: result.flags, cleaned: result.cleaned, status: result.status };
    });
  } else {
    const existingStudents: DuplicateCandidate[] = await fetchDuplicateCandidates(supabase, membership.schoolId);
    const mappedRows = allRows.map((r) => (r.mapped ?? {}) as MappedStudentRow);
    const siblingCandidates: DuplicateCandidate[] = mappedRows.map((mapped) => ({
      firstName: mapped.first_name ?? "",
      lastName: mapped.last_name ?? "",
      dob: mapped.dob ?? "",
    }));

    recomputed = allRows.map((row, index) => {
      const mapped = mappedRows[index];
      const siblings = siblingCandidates.filter((_, j) => j !== index);
      const result = checkRow(mapped, siblings, existingStudents);
      for (const f of result.flags) {
        categoryCounts[f.category] = (categoryCounts[f.category] ?? 0) + 1;
      }
      return { row, flags: result.flags, cleaned: result.cleaned, status: result.status };
    });
  }

  const quarantined = recomputed.filter((r) => r.row.status !== "committed" && r.status === "quarantined");
  const clean = recomputed.filter((r) => r.row.status !== "committed" && r.status === "mapped");
  const committed = recomputed.filter((r) => r.row.status === "committed");

  const committedEntityIds = committed
    .map((r) => r.row.committed_entity_id)
    .filter((id): id is string => Boolean(id));

  let activeEntityIds = new Set<string>();
  if (committedEntityIds.length > 0) {
    const { data: activeEntities } = await supabase
      .from(isGuardianBatch ? "guardians" : "students")
      .select("id")
      .in("id", committedEntityIds)
      .is("deleted_at", null)
      .returns<{ id: string }[]>();
    activeEntityIds = new Set((activeEntities ?? []).map((s) => s.id));
  }
  const hasActiveCommitted = committedEntityIds.some((id) => activeEntityIds.has(id));

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div>
        <Link href="/import" className="text-sm text-accent underline">
          &larr; Back to imports
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">Review this import</h1>
        <p className="mt-1 text-sm text-muted">
          {batch.source_system} · {isGuardianBatch ? "Guardians" : "Students"} ·{" "}
          <span className="font-mono">{allRows.length}</span> rows total.
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {notice && <Alert variant="notice">{notice}</Alert>}

      {showContinueSetup && (
        <div className={cn(CARD_STATIC, "flex flex-col gap-2 border-primary/30 bg-primary/5")}>
          <h2 className="text-sm font-medium text-foreground">Nice — your students are imported.</h2>
          <p className="text-sm text-muted">Next: create a class, enrol them, and write your first report.</p>
          <form action={continueFromImport}>
            <button type="submit" className={`${BUTTON_PRIMARY} mt-1 self-start`}>
              Continue setup →
            </button>
          </form>
        </div>
      )}

      {/* The data-problem report — a plain count of what's actually wrong
          with this file, by category, across every row regardless of
          whether it's been committed yet. */}
      <div className={cn(CARD_STATIC, "flex flex-col gap-3")}>
        <h2 className="text-sm font-medium text-foreground">What we found</h2>
        <div className="flex flex-wrap gap-4 font-mono text-xs text-subtle">
          <span>
            <strong className="text-foreground">{clean.length}</strong> clean
          </span>
          <span>
            <strong className="text-warning">{quarantined.length}</strong> need a look
          </span>
          <span>
            <strong className="text-success">{committed.length}</strong> committed
          </span>
        </div>
        {Object.keys(categoryCounts).length === 0 ? (
          <p className="text-sm text-muted">No issues detected in this file.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm text-foreground">
            {Object.entries(categoryCounts).map(([category, count]) => (
              <li key={category} className="flex justify-between">
                <span>{FLAG_CATEGORY_LABELS[category] ?? category}</span>
                <span className="font-mono text-subtle">{count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {canWrite && (
        <div className="flex flex-wrap gap-2">
          {clean.length > 0 && (
            <form action={commitAllClean}>
              <input type="hidden" name="batch_id" value={batchId} />
              <SubmitButton className={BUTTON_PRIMARY} pendingLabel="Committing…">
                Commit all {clean.length} clean row{clean.length === 1 ? "" : "s"}
              </SubmitButton>
            </form>
          )}
          {hasActiveCommitted && (
            <form action={undoImport}>
              <input type="hidden" name="batch_id" value={batchId} />
              <SubmitButton className={BUTTON_DESTRUCTIVE} pendingLabel="Undoing…">
                Undo this import
              </SubmitButton>
            </form>
          )}
        </div>
      )}

      {quarantined.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-foreground">Needs a look ({quarantined.length})</h2>
          {quarantined.map(({ row, flags, cleaned }) => (
            <RowCard
              key={row.id}
              batchId={batchId}
              row={row}
              flags={flags}
              cleaned={cleaned}
              canWrite={canWrite}
              isGuardianBatch={isGuardianBatch}
              targetFields={targetFields}
              fieldLabels={fieldLabels}
            />
          ))}
        </section>
      )}

      {clean.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-foreground">Clean — ready to commit ({clean.length})</h2>
          {clean.map(({ row, flags, cleaned }) => (
            <RowCard
              key={row.id}
              batchId={batchId}
              row={row}
              flags={flags}
              cleaned={cleaned}
              canWrite={canWrite}
              isGuardianBatch={isGuardianBatch}
              targetFields={targetFields}
              fieldLabels={fieldLabels}
            />
          ))}
        </section>
      )}

      {committed.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-foreground">Committed ({committed.length})</h2>
          <List>
            {committed.map(({ row }) => {
              const isActive = row.committed_entity_id ? activeEntityIds.has(row.committed_entity_id) : false;
              return (
                <ListRow key={row.id} className="text-sm">
                  <span className="text-foreground">
                    {row.mapped?.first_name} {row.mapped?.last_name}
                  </span>
                  <span className={isActive ? "text-success" : "text-subtle"}>
                    {isActive ? "Committed" : "Undone"}
                  </span>
                </ListRow>
              );
            })}
          </List>
        </section>
      )}
    </div>
  );
}

function RowCard({
  batchId,
  row,
  flags,
  cleaned,
  canWrite,
  isGuardianBatch,
  targetFields,
  fieldLabels,
}: {
  batchId: string;
  row: ImportRowFull;
  flags: (ConfidenceFlag | GuardianConfidenceFlag)[];
  cleaned: Record<string, string>;
  canWrite: boolean;
  isGuardianBatch: boolean;
  targetFields: readonly string[];
  fieldLabels: Record<string, string>;
}) {
  const displayName = `${cleaned.first_name ?? ""} ${cleaned.last_name ?? ""}`.trim() || "(no name)";
  const hasBlockingFlag = flags.some((f) => f.severity === "flag" && f.blocksCommit);

  return (
    <div className={cn(CARD_STATIC, "flex flex-col gap-3")}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-medium text-foreground">{displayName}</p>
        <span className="font-mono text-xs text-subtle">
          row {row.source_row_number ?? "?"} · confidence {(row.confidence ?? 1).toFixed(3)}
        </span>
      </div>

      {flags.length > 0 && (
        <ul className="flex flex-col gap-1">
          {flags.map((f, i) => (
            <ConfidenceFlagRow
              key={i}
              flag={f}
              before={f.field ? row.mapped?.[f.field] : undefined}
              after={f.field ? cleaned[f.field] : undefined}
            />
          ))}
        </ul>
      )}

      {row.error && (
        <p className="rounded-md border border-danger/30 bg-danger/5 px-3 py-1.5 text-xs text-danger">
          Last attempt: {row.error}
        </p>
      )}

      {canWrite && (
        <form action={approveRow} className="flex flex-col gap-3">
          <input type="hidden" name="batch_id" value={batchId} />
          <input type="hidden" name="row_id" value={row.id} />
          {/* Two columns were cramped even before the shell squeeze on a
              360-390px viewport (design/DESIGN-SYSTEM.md v1.1 §3.3) — one
              column below sm, two at sm, three at md+. */}
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 md:grid-cols-3">
            {targetFields.map((field) => (
              <label key={field} className="flex flex-col gap-1 text-xs text-muted">
                {fieldLabels[field]}
                <FieldInput field={field} value={cleaned[field] ?? ""} isGuardianBatch={isGuardianBatch} />
              </label>
            ))}
          </div>
          {hasBlockingFlag && <BlockingNotice />}
          <SubmitButton className={cn(BUTTON_SECONDARY, "self-start")} pendingLabel="Committing…">
            Approve &amp; commit
          </SubmitButton>
        </form>
      )}

      <p className="text-xs text-subtle">
        Leaving this row alone (not approving it) is how you skip it — it stays here, uncommitted, until you come
        back to it.
      </p>
    </div>
  );
}
