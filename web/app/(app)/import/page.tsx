import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { BUTTON_PRIMARY, FILE_INPUT_BASE } from "@/lib/styles";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { SubmitButton } from "@/components/ui/submit-button";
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

      {error && <Alert variant="error">{error}</Alert>}

      {canWrite ? (
        <Card className="flex flex-col gap-3">
          <form action={createImportBatch} className="flex flex-col gap-3">
            <fieldset className="flex flex-col gap-1 text-sm text-foreground">
              <legend className="mb-1">What are you importing?</legend>
              <div className="flex gap-4">
                {/* py-2 gives the whole label a ≥44px tap height on mobile
                    (design/DESIGN-SYSTEM.md v1.1 §2.6) — the visible radio
                    dot stays small, the label is the real hit area. */}
                <label className="flex items-center gap-2 rounded-md py-2 text-sm text-foreground hover:bg-surface-raised">
                  <input
                    type="radio"
                    name="entity_type"
                    value="students"
                    defaultChecked
                    className="accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                  Students
                </label>
                <label className="flex items-center gap-2 rounded-md py-2 text-sm text-foreground hover:bg-surface-raised">
                  <input
                    type="radio"
                    name="entity_type"
                    value="guardians"
                    className="accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                  Guardians
                </label>
              </div>
              <span className="text-xs text-subtle">
                Import students first — a guardian row can only link to a student that&apos;s
                already been imported.
              </span>
            </fieldset>
            <Field
              label="Where is this file from?"
              name="source_system"
              required
              placeholder="e.g. legacy SIS export, PowerSchool 2024…"
              help="Used as the default source for any row the file itself doesn't name one for."
            />
            <label className="flex flex-col gap-1 text-sm text-foreground">
              CSV file
              <input name="file" type="file" accept=".csv,text/csv" required className={FILE_INPUT_BASE} />
            </label>
            <SubmitButton className={cn(BUTTON_PRIMARY, "self-start")} pendingLabel="Uploading…">
              Upload &amp; continue
            </SubmitButton>
          </form>
        </Card>
      ) : (
        <p className="text-sm text-muted">Only staff can import records.</p>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Past imports</h2>
        <List>
          {(batches ?? []).map((b) => {
            const nextHref = pendingByBatch.has(b.id) ? `/import/${b.id}/map` : `/import/${b.id}/review`;
            return (
              <ListRow key={b.id}>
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
              </ListRow>
            );
          })}
          {(batches ?? []).length === 0 && <ListRowEmpty>No imports yet.</ListRowEmpty>}
        </List>
      </div>
    </div>
  );
}
