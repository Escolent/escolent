// Escolent AI gateway error types (plan Part C6 / D3).
//
// One base class so callers can `instanceof`-check uniformly, three concrete types so
// the failure-handling table in the plan (C6) maps onto real, distinguishable classes
// rather than string-matched messages.

export interface AiGatewayErrorOptions {
  /** ai_generations.id — set when a log row was written before the throw. */
  generationId?: string;
  cause?: unknown;
}

export class AiGatewayError extends Error {
  readonly generationId?: string;
  override readonly cause?: unknown;

  constructor(message: string, opts: AiGatewayErrorOptions = {}) {
    super(message);
    this.name = 'AiGatewayError';
    this.generationId = opts.generationId;
    this.cause = opts.cause;
  }
}

/**
 * Distinct trigger conditions produce the SAME error type, on purpose (plan C2's
 * "residual trade-off" + C6's new failure row):
 *   - 'preflight'            — C3 step 1, zero rows visible under the actor's own RLS
 *                              session. No Postgres error involved; no API call made yet.
 *   - 'ai_generations_insert'/'ai_content_insert' — a REAL Postgres 42501
 *     (insufficient_privilege) from the WITH CHECK on that table's INSERT policy
 *     (synchronous path only — service_role bypasses RLS entirely on the batch path).
 *   - 'ai_batch_runs_insert' — a REAL Postgres 42501 on scheduleBatchRun's INSERT
 *     (plan C4 step 1's `WITH CHECK (is_school_staff(school_id))` — the one moment
 *     the whole batch path checks a real identity; see batch.ts).
 *
 * Callers must NEVER retry an AiAuthzError (C6's "New rule") — retrying an
 * authorization failure just fails again, and in the realistic case, it is evidence of
 * an actual attempted cross-tenant write, not a transient condition.
 */
export type AiAuthzTrigger =
  | 'preflight'
  | 'ai_generations_insert'
  | 'ai_content_insert'
  | 'ai_batch_runs_insert';

export interface AiAuthzErrorOptions {
  trigger: AiAuthzTrigger;
  /** Postgres error code — '42501' for an insert rejection; undefined for the preflight case. */
  code?: string;
  generationId?: string;
  cause?: unknown;
}

export class AiAuthzError extends AiGatewayError {
  readonly trigger: AiAuthzTrigger;
  readonly code?: string;

  private constructor(message: string, opts: AiAuthzErrorOptions) {
    super(message, { generationId: opts.generationId, cause: opts.cause });
    this.name = 'AiAuthzError';
    this.trigger = opts.trigger;
    this.code = opts.code;
  }

  /** Call site 1 — C3 step 1. No API spend, no log row exists yet. */
  static preflight(subjectStudentId: string): AiAuthzError {
    return new AiAuthzError(
      `pre-flight RLS check failed: actor cannot see student ${subjectStudentId}`,
      { trigger: 'preflight' },
    );
  }

  /**
   * Call site 2 — a real 42501 on the ai_generations, ai_content, or ai_batch_runs
   * insert (C6's new row; C4 step 1 for the batch-schedule case).
   */
  static fromInsert(
    where: 'ai_generations_insert' | 'ai_content_insert' | 'ai_batch_runs_insert',
    code: string,
    opts: { generationId?: string; cause?: unknown } = {},
  ): AiAuthzError {
    return new AiAuthzError(`RLS rejected ${where} (Postgres ${code})`, {
      trigger: where,
      code,
      ...opts,
    });
  }
}

/**
 * ai_content insert failed AFTER a good ai_generations log (non-RLS — a transient DB
 * error, not an authz rejection). Retryable by the CALLER without re-calling Claude:
 * carries both the FK target (generationId) and the exact row that failed to insert,
 * so a retry can resubmit it as-is.
 */
export interface AiContentErrorOptions {
  generationId: string;
  contentPayload: Record<string, unknown>;
  cause?: unknown;
}

export class AiContentError extends AiGatewayError {
  readonly contentPayload: Record<string, unknown>;

  constructor(message: string, opts: AiContentErrorOptions) {
    super(message, { generationId: opts.generationId, cause: opts.cause });
    this.name = 'AiContentError';
    this.contentPayload = opts.contentPayload;
  }
}
