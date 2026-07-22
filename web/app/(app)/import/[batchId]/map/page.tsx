import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_STATIC } from "@/lib/styles";
import { REQUIRED_TARGET_FIELDS, STUDENT_TARGET_FIELDS } from "@/lib/import/confidence";
import { FIELD_LABELS } from "@/lib/import/field-labels";
import { guessTargetField } from "@/lib/import/mapping";
import { submitMapping } from "./actions";

interface BatchRow {
  id: string;
  source_system: string;
  row_count: number | null;
}

interface ImportRowSample {
  raw: Record<string, string>;
}

export default async function MapImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ batchId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { batchId } = await params;
  const { error } = await searchParams;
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

  const { count: pendingCount } = await supabase
    .from("import_rows")
    .select("id", { count: "exact", head: true })
    .eq("batch_id", batchId)
    .eq("status", "pending");

  if (!pendingCount || pendingCount === 0) {
    // Nothing left to map (either already mapped, or the batch was empty) —
    // the review screen is the useful next stop, not this form.
    redirect(`/import/${batchId}/review`);
  }

  const { data: sample } = await supabase
    .from("import_rows")
    .select("raw")
    .eq("batch_id", batchId)
    .order("source_row_number", { ascending: true })
    .limit(1)
    .maybeSingle<ImportRowSample>();

  const headers = sample ? Object.keys(sample.raw) : [];

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <Link href="/import" className="text-sm text-accent underline">
          &larr; Back to imports
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">Map your columns</h1>
        <p className="mt-1 text-sm text-muted">
          {batch.source_system} · <span className="font-mono">{pendingCount}</span> rows to map. Tell us which
          column is which — we&apos;ve already guessed where it looked obvious.
        </p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p>
      )}

      {!canWrite ? (
        <p className="text-sm text-muted">Only staff can map an import.</p>
      ) : headers.length === 0 ? (
        <p className="text-sm text-muted">This import has no rows to map.</p>
      ) : (
        <form action={submitMapping} className={cn(CARD_STATIC, "flex flex-col gap-4")}>
          <input type="hidden" name="batch_id" value={batch.id} />

          <p className="text-xs text-subtle">
            Required: {REQUIRED_TARGET_FIELDS.map((f) => FIELD_LABELS[f]).join(", ")} — a student record can&apos;t
            be saved without these.
          </p>

          <div className="flex flex-col divide-y divide-border">
            {headers.map((header, index) => {
              const guess = guessTargetField(header);
              return (
                <div key={header} className="flex items-center justify-between gap-4 py-3">
                  <input type="hidden" name={`header_${index}`} value={header} />
                  <span className="font-mono text-sm text-foreground">{header}</span>
                  <select
                    name={`target_${index}`}
                    defaultValue={guess}
                    className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
                  >
                    <option value="">Don&apos;t import this column</option>
                    {STUDENT_TARGET_FIELDS.map((f) => (
                      <option key={f} value={f}>
                        {FIELD_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2">
            <button type="submit" className={BUTTON_PRIMARY}>
              Check for issues &amp; review
            </button>
            <Link href="/import" className={BUTTON_SECONDARY}>
              Cancel
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
