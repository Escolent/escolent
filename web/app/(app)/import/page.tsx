import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { BUTTON_PRIMARY, CARD_STATIC } from "@/lib/styles";
import { createImportBatch } from "./actions";

interface BatchRow {
  id: string;
  source_system: string;
  status: string;
  row_count: number | null;
  created_at: string;
  entity_type: "students" | "guardians";
}

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { error } = await searchParams;
  const canWrite = isStaffRole(membership.role);

  const supabase = await createClient();
  const { data: batches } = await supabase
    .from("import_batches")
    .select("id, source_system, status, row_count, created_at, entity_type")
    .eq("school_id", membership.schoolId)
    .order("created_at", { ascending: false })
    .returns<BatchRow[]>();

  const batchIds = (batches ?? []).map((b) => b.id);
  let pendingByBatch = new Set<string>();
  if (batchIds.length > 0) {
    const { data: pendingRows } = await supabase
      .from("import_rows")
      .select("batch_id")
      .eq("status", "pending")
      .in("batch_id", batchIds)
      .returns<{ batch_id: string }[]>();
    pendingByBatch = new Set((pendingRows ?? []).map((r) => r.batch_id));
  }

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Import</h1>
        <p className="mt-1 text-sm text-muted">
          Upload a CSV export from your old system. We&apos;ll flag anything that looks
          uncertain — you decide what actually lands in the record, nothing is committed
          without you looking at it first.
        </p>
      </div>

      {error && (
        <p className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      {canWrite ? (
        <form action={createImportBatch} className={cn(CARD_STATIC, "flex flex-col gap-3")}>
          <fieldset className="flex flex-col gap-1 text-sm text-foreground">
            <legend className="mb-1">What are you importing?</legend>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="radio" name="entity_type" value="students" defaultChecked />
                Students
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="radio" name="entity_type" value="guardians" />
                Guardians
              </label>
            </div>
            <span className="text-xs text-subtle">
              Import students first — a guardian row can only link to a student that&apos;s
              already been imported.
            </span>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm text-foreground">
            Where is this file from?
            <input
              name="source_system"
              required
              placeholder="e.g. legacy SIS export, PowerSchool 2024…"
              className="rounded-md border border-border bg-surface px-3 py-2 outline-none focus:border-primary focus:ring-1 focus:ring-ring"
            />
            <span className="text-xs text-subtle">
              Used as the default source for any row the file itself doesn&apos;t name one for.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-sm text-foreground">
            CSV file
            <input
              name="file"
              type="file"
              accept=".csv,text/csv"
              required
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none file:mr-3 file:rounded-md file:border-0 file:bg-surface-raised file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground"
            />
          </label>
          <button type="submit" className={cn(BUTTON_PRIMARY, "self-start")}>
            Upload &amp; continue
          </button>
        </form>
      ) : (
        <p className="text-sm text-muted">Only staff can import records.</p>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Past imports</h2>
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
          {(batches ?? []).map((b) => {
            const nextHref = pendingByBatch.has(b.id) ? `/import/${b.id}/map` : `/import/${b.id}/review`;
            return (
              <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {b.source_system}{" "}
                    <span className="font-normal text-subtle">
                      · {b.entity_type === "guardians" ? "Guardians" : "Students"}
                    </span>
                  </p>
                  <p className="font-mono text-xs text-subtle">
                    {b.row_count ?? 0} rows · {new Date(b.created_at).toLocaleString()}
                  </p>
                </div>
                <Link href={nextHref} className="text-sm text-accent underline">
                  {pendingByBatch.has(b.id) ? "Finish mapping" : "Review"}
                </Link>
              </li>
            );
          })}
          {(batches ?? []).length === 0 && (
            <li className="px-4 py-3 text-sm text-muted">No imports yet.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
