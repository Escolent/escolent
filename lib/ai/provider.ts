// Escolent AI gateway — the provider abstraction (plan C5 / D6). No SDK import in this
// file: gateway.ts (and, in step 3, batch.ts) depend on this interface, not on
// '@anthropic-ai/sdk' directly, so provider-anthropic.ts stays the only file that does
// (CLAUDE.md non-negotiable #3 / ADR-002 — "switching providers becomes a one-file
// change").
import type { ApiModel } from './model.js';

export interface CompleteParams {
  model: ApiModel;
  /** Deterministic footer built from prompts.params — never user-supplied input. */
  system: string;
  /** The rendered template (render.ts's output). */
  user: string;
  maxTokens: number;
}

export interface CompleteResult {
  /** Concatenated text content blocks. */
  output: string;
  usage: {
    /** Uncached remainder only — see model.ts's Usage doc comment. */
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
  };
  /** For refusal/empty-output detection (plan C6). */
  stopReason: string | null;
}

export interface Provider {
  complete(p: CompleteParams): Promise<CompleteResult>;
  /** Batch path — step 3. Not implemented by any Provider in this step. */
  submitBatch(...args: unknown[]): Promise<never>;
  /** Batch path — step 3. Not implemented by any Provider in this step. */
  results(...args: unknown[]): Promise<never>;
}
