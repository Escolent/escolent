// Escolent AI gateway — the provider abstraction (plan C5 / D6, extended in step 3 for
// the batch path). No SDK import in this file: gateway.ts and batch.ts depend on this
// interface, not on '@anthropic-ai/sdk' directly, so provider-anthropic.ts stays the
// only file that does (CLAUDE.md non-negotiable #3 / ADR-002 — "switching providers
// becomes a one-file change").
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

export interface BatchRequestItem {
  /** Opaque to the provider — batch.ts encodes {runId}:{studentId}:{classId}, decodes it back on ingest. */
  customId: string;
  model: ApiModel;
  /** The shared, per-school system prefix (rubric/house-style/syllabus) — plan C4 step 2. */
  system: string;
  /** True only if `system` clears the ~4096-token minimum cacheable prefix (plan C4 step 2). */
  cacheSystem: boolean;
  user: string;
  maxTokens: number;
}

export interface SubmitBatchResult {
  batchId: string;
}

export interface BatchStatus {
  /** Anthropic's own enum: 'in_progress' while running, 'ended' once every item has a result. */
  processingStatus: 'in_progress' | 'canceling' | 'ended';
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
  usage?: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
  };
  stopReason?: string | null;
}

export interface Provider {
  complete(p: CompleteParams): Promise<CompleteResult>;
  submitBatch(items: BatchRequestItem[]): Promise<SubmitBatchResult>;
  batchStatus(batchId: string): Promise<BatchStatus>;
  batchResults(batchId: string): AsyncIterable<BatchResultItem>;
}
