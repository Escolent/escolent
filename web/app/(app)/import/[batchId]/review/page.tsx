import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { BUTTON_DESTRUCTIVE, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_STATIC } from "@/lib/styles";
import {
  checkRow,
  STUDENT_TARGET_FIELDS,
  type ConfidenceFlag,
  type DuplicateCandidate,
  type MappedStudentRow,
} from "@/lib/import/confidence";
import { FIELD_LABELS, FLAG_CATEGORY_LABELS } from "@/lib/import/field-labels";
import { fetchDuplicateCandidates } from "@/lib/import/students-context";
import { approveRow, commitAllClean, undoImport } from "./actions";

const ENROLLMENT_STATUS_OPTIONS = ["applicant", "enrolled", "withdrawn", "alumnus"] as const;

interface BatchRow {
  id: string;
  source_system: string;
  row_count: number | null;
}

interface ImportRowFull {
  id: string;
  source_row_number: number | null;
  raw: Record<string, string>;
  mapped: MappedStudentRow | null;
  status: "pending" | "mapped" | "quarantined" | "committed";
  confidence: number | null;
  error: string | null;
  committed_entity_id: string | null;
}

function severityClasses(severity: ConfidenceFlag["severity"]): string {
  return severity === "flag"
    ? "border-warning/30 bg-warning/5 text-warning"
    : "border-border bg-surface-raised text-muted";
}

function FieldInput({ field, value }: { field: (typeof STUDENT_TARGET_FIELDS)[number]; value: string }) {
  if (field === "enrollment_status") {
    return (
      <select
        name={field}
        defaultValue={ENROLLMENT_STATUS_OPTIONS.includes(value as (typeof ENROLLMENT_STATUS_OPTIONS)[number]) ? value : ""}
        className="rounded-md border border-border bg-surface px-2 py-1 text-sm"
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
  return (
    <input
      name={field}
      defaultValue={value}
      type={field === "dob" || field === "admission_date" ? "date" : "text"}
      className="rounded-md border border-border bg-surface px-2 py-1 text-sm"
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
    .select("id, source_system, row_count")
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
  const existingStudents: DuplicateCandidate[] = await fetchDuplicateCandidates(supabase, membership.schoolId);
  const siblingCandidates: DuplicateCandidate[] = allRows.map((r) => ({
    firstName: r.mapped?.first_name ?? "",
    lastName: r.mapped?.last_name ?? "",
    dob: r.mapped?.dob ?? "",
  }));

  const categoryCounts: Record<string, number> = {};
  const recomputed = allRows.map((row, index) => {
    const siblings = siblingCandidates.filter((_, j) => j !== index);
    const result = checkRow(row.mapped ?? {}, siblings, existingStudents);
    for (const f of result.flags) {
      categoryCounts[f.category] = (categoryCounts[f.category] ?? 0) + 1;
    }
    return { row, ...result };
  });

  const quarantined = recomputed.filter((r) => r.row.status !== "committed" && r.status === "quarantined");
  const clean = recomputed.filter((r) => r.row.status !== "committed" && r.status === "mapped");
  const committed = recomputed.filter((r) => r.row.status === "committed");

  const committedStudentIds = committed
    .map((r) => r.row.committed_entity_id)
    .filter((id): id is string => Boolean(id));

  let activeStudentIds = new Set<string>();
  if (committedStudentIds.length > 0) {
    const { data: activeStudents } = await supabase
      .from("students")
      .select("id")
      .in("id", committedStudentIds)
      .is("deleted_at", null)
      .returns<{ id: string }[]>();
    activeStudentIds = new Set((activeStudents ?? []).map((s) => s.id));
  }
  const hasActiveCommitted = committedStudentIds.some((id) => activeStudentIds.has(id));

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div>
        <Link href="/import" className="text-sm text-accent underline">
          &larr; Back to imports
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">Review this import</h1>
        <p className="mt-1 text-sm text-muted">
          {batch.source_system} · <span className="font-mono">{allRows.length}</span> rows total.
        </p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p>
      )}
      {notice && (
        <p className="rounded-md border border-border bg-surface-raised px-3 py-2 text-sm text-muted">{notice}</p>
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
              <button type="submit" className={BUTTON_PRIMARY}>
                Commit all {clean.length} clean row{clean.length === 1 ? "" : "s"}
              </button>
            </form>
          )}
          {hasActiveCommitted && (
            <form action={undoImport}>
              <input type="hidden" name="batch_id" value={batchId} />
              <button type="submit" className={BUTTON_DESTRUCTIVE}>
                Undo this import
              </button>
            </form>
          )}
        </div>
      )}

      {quarantined.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-foreground">Needs a look ({quarantined.length})</h2>
          {quarantined.map(({ row, flags, cleaned }) => (
            <RowCard key={row.id} batchId={batchId} row={row} flags={flags} cleaned={cleaned} canWrite={canWrite} />
          ))}
        </section>
      )}

      {clean.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-foreground">Clean — ready to commit ({clean.length})</h2>
          {clean.map(({ row, flags, cleaned }) => (
            <RowCard key={row.id} batchId={batchId} row={row} flags={flags} cleaned={cleaned} canWrite={canWrite} />
          ))}
        </section>
      )}

      {committed.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-foreground">Committed ({committed.length})</h2>
          <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
            {committed.map(({ row }) => {
              const isActive = row.committed_entity_id ? activeStudentIds.has(row.committed_entity_id) : false;
              return (
                <li key={row.id} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span className="text-foreground">
                    {row.mapped?.first_name} {row.mapped?.last_name}
                  </span>
                  <span className={isActive ? "text-success" : "text-subtle"}>
                    {isActive ? "Committed" : "Undone"}
                  </span>
                </li>
              );
            })}
          </ul>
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
}: {
  batchId: string;
  row: ImportRowFull;
  flags: ConfidenceFlag[];
  cleaned: MappedStudentRow;
  canWrite: boolean;
}) {
  const displayName = `${cleaned.first_name ?? ""} ${cleaned.last_name ?? ""}`.trim() || "(no name)";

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
            <li key={i} className={cn("rounded-md border px-3 py-1.5 text-xs", severityClasses(f.severity))}>
              {f.message}
            </li>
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
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {STUDENT_TARGET_FIELDS.map((field) => (
              <label key={field} className="flex flex-col gap-1 text-xs text-muted">
                {FIELD_LABELS[field]}
                <FieldInput field={field} value={cleaned[field] ?? ""} />
              </label>
            ))}
          </div>
          <button type="submit" className={cn(BUTTON_SECONDARY, "self-start")}>
            Approve &amp; commit
          </button>
        </form>
      )}

      <p className="text-xs text-subtle">
        Leaving this row alone (not approving it) is how you skip it — it stays here, uncommitted, until you come
        back to it.
      </p>
    </div>
  );
}
