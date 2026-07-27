// Escolent AI gateway — the provider abstraction (plan C5 / D6, extended in step 3 for
// the batch path; widened for genuine multi-provider support, 2026-07-27). No SDK
// import in this file: gateway.ts and batch.ts depend on this interface, not on
// '@anthropic-ai/sdk' or '@google/genai' directly, so provider-anthropic.ts /
// provider-gemini.ts stay the only files that do (CLAUDE.md non-negotiable #3 /
// ADR-002 — "switching providers becomes a one-file change").
//
// Widened from the original Anthropic-only shape: `model` is now a plain, opaque
// string (each provider owns its own model-id space and validates it via its own
// resolveModel(), rather than the gateway importing one shared, Anthropic-only
// `ApiModel` union). Cost accounting moved onto the provider too, computed INLINE
// inside complete()/batchResults() rather than via a separate method the caller
// invokes afterward — see CompleteResult.costUsd's own doc comment for why (in
// short: a separate cost() method would only ever see the already-collapsed generic
// `Usage` below, losing Anthropic's real cache read/creation pricing split).

export interface CompleteParams {
  model: string;
  /** Deterministic footer built from prompts.params — never user-supplied input. */
  system: string;
  /** The rendered template (render.ts's output). */
  user: string;
  maxTokens: number;
}

/**
 * Generic: SOME tokens were served from a cache, however THIS provider's caching
 * mechanism actually works. Anthropic's real mechanism is an inline read/creation
 * split with different pricing multipliers for each — that split is preserved
 * internally in provider-anthropic.ts's own cost() (see its comment), and only the
 * SUM is exposed here, since a provider whose caching works differently (e.g. a
 * separate cached-resource-by-name model) has no honest way to fill two
 * Anthropic-shaped fields. A provider with no caching support just omits this field.
 */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
}

export interface CompleteResult {
  /** Concatenated text content blocks. */
  output: string;
  usage: Usage;
  /**
   * Computed by the provider itself, INSIDE complete() — before any collapsing to
   * the generic `usage` shape above. This is what "cost_usd stays exactly accurate
   * regardless" (the 2026-07-27 cache-precision decision) means in practice:
   * Anthropic's real cache read/creation split (two different pricing multipliers)
   * is still fully available at the moment this is computed, even though `usage`
   * above only exposes the collapsed sum. Callers (gateway.ts, batch.ts) must use
   * THIS field directly and never recompute cost from `usage` themselves — doing so
   * would silently lose the precision this field exists to preserve.
   */
  costUsd: number;
  /** For refusal/empty-output detection (plan C6). */
  stopReason: string | null;
}

export interface BatchRequestItem {
  /** Opaque to the provider — batch.ts encodes {runId}:{studentId}:{classId}, decodes it back on ingest. */
  customId: string;
  model: string;
  /** The shared, per-school system prefix (rubric/house-style/syllabus) — plan C4 step 2. */
  system: string;
  /** True only if `system` clears the calling provider's own minimum cacheable-prefix
   * threshold (plan C4 step 2 — was Anthropic-specific `cacheSystem`, renamed since
   * "clears the minimum" is a per-provider fact, not a universal one). A provider
   * with no batch caching support just ignores this. */
  cacheableSystem: boolean;
  user: string;
  maxTokens: number;
}

export interface SubmitBatchResult {
  batchId: string;
}

/** Generic vocabulary every provider translates its own native batch status into —
 * replaces the field that used to be typed, verbatim, as "Anthropic's own enum." */
export type BatchState = 'pending' | 'processing' | 'completed' | 'failed';

export interface BatchStatus {
  state: BatchState;
  counts: {
    processing: number;
    succeeded: number;
    errored: number;
    canceled: number;
    expired: number;
  };
}

export interface BatchResultItem {
  customId: string;
  status: 'succeeded' | 'errored' | 'canceled' | 'expired';
  /** Only set when status === 'succeeded'. */
  output?: string;
  usage?: Usage;
  /** Same precision guarantee as CompleteResult.costUsd — computed by the provider
   * from its own raw per-item usage before any collapsing. Only set when status ===
   * 'succeeded' (errored/canceled/expired items were never billed). */
  costUsd?: number;
  stopReason?: string | null;
}

export interface Provider {
  /** Which provider this is — 'anthropic' | 'gemini' | ... Used for logging/diagnostics. */
  readonly id: string;
  /** Fail-closed model resolution — moved OFF the old shared model.ts, since each
   * provider now owns its own model-id space and alias vocabulary. Throws on an
   * unrecognized value rather than guessing, same discipline as before. */
  resolveModel(value: string | null | undefined): string;
  complete(p: CompleteParams): Promise<CompleteResult>;
  submitBatch(items: BatchRequestItem[]): Promise<SubmitBatchResult>;
  batchStatus(batchId: string): Promise<BatchStatus>;
  batchResults(batchId: string): AsyncIterable<BatchResultItem>;
}
