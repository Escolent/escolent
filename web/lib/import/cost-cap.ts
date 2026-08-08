// Escolent migration agent — the R1-24 AI cost cap ($10/migration).
//
// Honest scope note, read this before wiring anything in: as of this file's
// creation, the migration agent makes ZERO AI calls anywhere. Ingest is
// CSV-only (createImportBatch in app/(app)/import/actions.ts never accepts
// anything but .csv/text/csv), and column mapping is 100% rule-based
// (mapping-proposer.ts's exact/alias/fuzzy tiers — see that file's own
// header: the LLM fallback, `createLlmMappingProposer`, is "NOT built yet,
// real API credit is still blocked"). R1-04's OCR path (photographed
// registers) doesn't exist yet either — there is no image/PDF upload
// surface at all today.
//
// So this module is real, tested, drop-in infrastructure for a gate that
// has nothing to gate yet. It is not dead code in the sense of being
// unreachable by design — it's written exactly against R1-24's language so
// that the day `createLlmMappingProposer` or an OCR step makes its first
// real `ai.run()` call, wiring in `checkMigrationCostCap` is a small,
// mechanical addition at that one call site, not a redesign. Until then,
// nothing in the running system exercises this gate, and no PR description
// or status label should claim R1-24 is "enforced" — only that the cap
// logic exists and is tested.
//
// Pure decision logic lives here (no Supabase, no fetch — same discipline
// as confidence.ts / guardian-confidence.ts). The one DB read this needs
// (summing what a batch has already spent) is a separate, thin function
// below, kept out of the pure core for the same testability reason every
// other file in this directory keeps I/O out of its rule engine.

/** REQUIREMENTS.md R1-24's number, named once so it's never a silent magic
 * literal at more than one call site. */
export const MIGRATION_AI_COST_CAP_USD = 10;

export interface MigrationCostCapResult {
  /** Total spend if the next call is made: priorSpendUsd + projectedNextCallUsd. */
  totalIfProceedingUsd: number;
  /** True once totalIfProceedingUsd would meet or exceed the cap. */
  wouldExceedCap: boolean;
  /**
   * R1-24's exact behaviour: "the system MUST warn the operator and require
   * explicit confirmation to proceed." True whenever wouldExceedCap is true
   * — this field exists separately (rather than callers just reading
   * wouldExceedCap) so a caller's gating branch reads as a direct
   * requirement citation, not an inference.
   */
  requiresConfirmation: boolean;
}

/**
 * WHEN a migration batch's estimated cost would exceed $10 before any AI
 * call is made, THEN the system MUST warn the operator and require explicit
 * confirmation to proceed (R1-24). Called before every prospective AI call
 * in the migration path — never after, since the requirement is a
 * before-the-call warning, not an after-the-fact log entry.
 *
 * `priorSpendUsd` is this batch's already-logged AI spend (see
 * `getImportBatchAiSpend` below). `projectedNextCallUsd` is the caller's own
 * best estimate for the call it's about to make — this function does not
 * know how to price a call itself, that's a provider/model concern
 * (lib/ai/provider-anthropic.ts already owns real pricing math and should
 * be the source of this number once a real call site exists).
 */
export function checkMigrationCostCap(
  priorSpendUsd: number,
  projectedNextCallUsd: number,
  capUsd: number = MIGRATION_AI_COST_CAP_USD,
): MigrationCostCapResult {
  const totalIfProceedingUsd = priorSpendUsd + projectedNextCallUsd;
  const wouldExceedCap = totalIfProceedingUsd >= capUsd;
  return {
    totalIfProceedingUsd,
    wouldExceedCap,
    requiresConfirmation: wouldExceedCap,
  };
}

/**
 * Minimal shape this module needs from a Supabase client — kept this narrow
 * (rather than importing the real SupabaseClient type) so this file's tests
 * can pass a trivial fake without pulling in @supabase/supabase-js, matching
 * the dependency-light posture of the rest of lib/import/.
 */
export interface CostCapQueryClient {
  from(table: "ai_generations"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): Promise<{
          data: { cost_usd: number | null }[] | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
}

/**
 * Sums this batch's AI spend so far. Reads `ai_generations` filtered on
 * `task = 'import.column_mapping'` (the task name mapping-proposer.ts's own
 * header comment already names for the not-yet-built LLM fallback) AND
 * `school_id` — school_id is included even though RLS already scopes the
 * caller's own session to their school, as defense in depth matching this
 * codebase's "isolation lives in the database, filters are a second layer"
 * posture, not a substitute for it.
 *
 * Deliberately does NOT filter by import_batch_id via a dedicated column —
 * no such column exists on ai_generations today, and adding one for a call
 * site that doesn't exist yet would be exactly the kind of schema-ahead-of-
 * behavior speculation this module's header warns against. When a real call
 * site is built, the natural place to carry the batch id is
 * `ai_generations.input` (already a free-form jsonb column storing whatever
 * was sent to the model) — e.g. `input->>'import_batch_id' = batchId` — at
 * which point this function's WHERE clause gains one more `.eq()`, not a
 * migration.
 */
export async function getImportBatchAiSpend(
  supabase: CostCapQueryClient,
  schoolId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("ai_generations")
    .select("cost_usd")
    .eq("school_id", schoolId)
    .eq("task", "import.column_mapping");

  if (error) {
    throw new Error(`Could not read this migration's AI spend so far: ${error.message}`);
  }

  return (data ?? []).reduce((sum, row) => sum + (row.cost_usd ?? 0), 0);
}
