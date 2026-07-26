import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { cn } from "@/lib/utils";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_STATIC, SELECT_BASE } from "@/lib/styles";
import { Alert } from "@/components/ui/alert";
import { REQUIRED_TARGET_FIELDS, STUDENT_TARGET_FIELDS } from "@/lib/import/confidence";
import { GUARDIAN_REQUIRED_FIELDS, GUARDIAN_TARGET_FIELDS } from "@/lib/import/guardian-fields";
import { FIELD_LABELS, GUARDIAN_FIELD_LABELS } from "@/lib/import/field-labels";
import {
  createGuardianMappingProposer,
  createRuleBasedMappingProposer,
  type MappingProposal,
} from "@/lib/import/mapping-proposer";
import { submitMapping } from "./actions";

// The rule-based proposers are today's only MappingProposer implementations
// — zero AI spend, all three tiers (exact/alias/fuzzy) rule-based. A future
// LLM-assisted proposer (not built yet, see mapping-proposer.ts's header
// comment) would be constructed and injected here instead; nothing else on
// this page would need to change.
const studentProposer = createRuleBasedMappingProposer();
const guardianProposer = createGuardianMappingProposer();

// Only a proposal at least this confident pre-selects the dropdown — exact
// and alias matches always clear it (1.0 / 0.9); a fuzzy match only does
// when it's a very close typo. Below this, the hint still renders but the
// dropdown stays on "Don't import this column" so a shaky guess is never
// silently pre-applied.
const AUTO_SELECT_THRESHOLD = 0.85;

interface BatchRow {
  id: string;
  source_system: string;
  row_count: number | null;
  entity_type: "students" | "guardians";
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

  const isGuardianBatch = batch.entity_type === "guardians";
  const targetFields: readonly string[] = isGuardianBatch ? GUARDIAN_TARGET_FIELDS : STUDENT_TARGET_FIELDS;
  const requiredFields: readonly string[] = isGuardianBatch ? GUARDIAN_REQUIRED_FIELDS : REQUIRED_TARGET_FIELDS;
  const fieldLabels: Record<string, string> = isGuardianBatch ? GUARDIAN_FIELD_LABELS : FIELD_LABELS;

  // Resolved once, up front — the page is already an async Server
  // Component, so this is a plain await, not a new async boundary.
  // sampleValues is always [] today (Tier 4/value-signal isn't built yet;
  // see mapping-proposer.ts) but the call site already matches the shape a
  // future proposer (rule-based or LLM) needs, so wiring that in later
  // touches no call site, only which proposer is constructed above.
  //
  // Branches on entity type (rather than calling through the shared
  // `proposer` variable above) because MappingProposer<TField>'s
  // `proposeMapping` needs its OWN entity's target-field array, not the
  // widened `readonly string[]` — TypeScript can't narrow which concrete
  // proposer/field-list pair goes together from a runtime boolean alone.
  const proposalsByHeader: MappingProposal<string>[][] = isGuardianBatch
    ? await Promise.all(headers.map((header) => guardianProposer.proposeMapping(header, [], GUARDIAN_TARGET_FIELDS)))
    : await Promise.all(headers.map((header) => studentProposer.proposeMapping(header, [], STUDENT_TARGET_FIELDS)));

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

      {error && <Alert variant="error">{error}</Alert>}

      {!canWrite ? (
        <p className="text-sm text-muted">Only staff can map an import.</p>
      ) : headers.length === 0 ? (
        <p className="text-sm text-muted">This import has no rows to map.</p>
      ) : (
        <form action={submitMapping} className={cn(CARD_STATIC, "flex flex-col gap-4")}>
          <input type="hidden" name="batch_id" value={batch.id} />

          <p className="text-xs text-subtle">
            Required: {requiredFields.map((f) => fieldLabels[f]).join(", ")} — a{" "}
            {isGuardianBatch ? "guardian" : "student"} record can&apos;t be saved without these.
            {isGuardianBatch && " (Student ID names which already-imported student this guardian links to.)"}
          </p>

          <div className="flex flex-col divide-y divide-border">
            {headers.map((header, index) => {
              const top = proposalsByHeader[index][0] as MappingProposal<string> | undefined;
              const guess = top && top.confidence >= AUTO_SELECT_THRESHOLD ? top.targetField : "";
              return (
                <div key={header} className="flex flex-col gap-1 py-3">
                  {/* Stacks below sm — a long CSV header name beside a
                      select was the one outright horizontal-scroll trigger
                      the design audit found (design/DESIGN-SYSTEM.md v1.1
                      §3.3): this row never wrapped at all before. */}
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <input type="hidden" name={`header_${index}`} value={header} />
                    <span className="break-all font-mono text-sm text-foreground">{header}</span>
                    <select name={`target_${index}`} defaultValue={guess} className={SELECT_BASE}>
                      <option value="">Don&apos;t import this column</option>
                      {targetFields.map((f) => (
                        <option key={f} value={f}>
                          {fieldLabels[f]}
                        </option>
                      ))}
                    </select>
                  </div>
                  {top && (
                    <p className="text-left text-xs text-subtle sm:text-right">
                      Guessed {fieldLabels[top.targetField]} — {top.rationale}
                    </p>
                  )}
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
