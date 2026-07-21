// Escolent AI gateway — shared Postgres reads/writes. Used by BOTH gateway.ts (the
// synchronous path, authenticated client) and batch.ts (the headless path, service_role
// client) — this file is credential-agnostic; whichever client the caller passes
// through determines what RLS actually allows. Extracted from gateway.ts (step 3) so
// the idempotency-safe insert logic exists in exactly one place rather than being
// re-derived (and potentially drifting) for the batch path.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { AiAuthzError, AiContentError, AiGatewayError } from './errors.js';
import type { AiTask } from './tasks.js';

/** Postgres SQLSTATE for insufficient_privilege — what an RLS WITH CHECK rejection raises. */
export const RLS_REJECTION_CODE = '42501';
/** Postgres SQLSTATE for unique_violation — a retry landing on a row that already exists. */
export const UNIQUE_VIOLATION_CODE = '23505';

export interface PromptRow {
  id: string;
  version: number;
  template: string;
  model_default: string | null;
  params: { max_words?: number; audience?: string } | null;
}

/**
 * Resolves the prompt for a task: school override wins over the global default; among
 * ties, the newest active version (plan C3 step 2 / C4 step 1 — schedule-time
 * resolution reuses this same logic). Two safely-parameterized queries, not one
 * templated `.or()` string — `.eq()`/`.is()` serialize the value as a parameter, never
 * a string splice, which matters because PostgREST's `.or()` takes a raw
 * filter-expression string by design and does not escape it.
 *
 * Whichever client is passed determines enforcement: called with the actor's own
 * authenticated client (gateway.ts, scheduleBatchRun), RLS's is_school_member scopes
 * this to what the actor can read; called with service_role (nothing in this step
 * does that for prompt resolution), it would see everything — schedule-time
 * resolution is deliberately the ONLY place batch touches prompts, using the staff
 * member's own session, exactly like the synchronous path.
 */
export async function resolvePrompt(
  sb: SupabaseClient,
  task: AiTask,
  schoolId: string,
): Promise<PromptRow> {
  let prompt: PromptRow | null = null;
  {
    const { data, error } = await sb
      .from('prompts')
      .select('id, version, template, model_default, params')
      .eq('key', task)
      .eq('is_active', true)
      .eq('school_id', schoolId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle<PromptRow>();
    if (error) {
      throw new AiGatewayError('prompt resolution failed (school override lookup)', { cause: error });
    }
    prompt = data;
  }
  if (!prompt) {
    const { data, error } = await sb
      .from('prompts')
      .select('id, version, template, model_default, params')
      .eq('key', task)
      .eq('is_active', true)
      .is('school_id', null)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle<PromptRow>();
    if (error) {
      throw new AiGatewayError('prompt resolution failed (global default lookup)', { cause: error });
    }
    prompt = data;
  }
  if (!prompt) {
    throw new AiGatewayError(`no active prompt for task '${task}'`);
  }
  return prompt;
}

export interface AiGenerationInsertRow {
  /**
   * Idempotency key. On the synchronous path (gateway.ts): a fresh randomUUID()
   * generated once per run() call, before the retry loop, reused verbatim across
   * every attempt. On the batch path (batch.ts): a value DETERMINISTICALLY derived
   * from the item's custom_id, so re-ingesting the same batch item on a retry lands
   * on the SAME request_id rather than a fresh one — see
   * 20260721100000_ai_log_idempotency_keys.sql for why this column exists at all.
   */
  request_id: string;
  school_id: string;
  prompt_id: string;
  prompt_version: number;
  task: AiTask;
  model: string;
  input: Record<string, string>;
  output: { text: string } | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_ms: number;
  /**
   * 'timeout' is only ever produced by the batch path (an 'expired' Anthropic Batch
   * item — plan C4 step 3 / C6). The synchronous path (gateway.ts) never produces it.
   */
  status: 'ok' | 'error' | 'timeout';
}

/**
 * Inserts one ai_generations row. A real Postgres 42501 (the RLS WITH CHECK rejecting
 * the row's school_id — only reachable on the synchronous path; service_role bypasses
 * RLS entirely) throws AiAuthzError immediately, on the FIRST attempt — never retried.
 *
 * A unique violation (23505) on request_id means an EARLIER attempt's insert actually
 * committed while its response was lost — exactly the race request_id exists to guard
 * against. Rather than treating that as a fresh failure (or, worse, silently inserting
 * a duplicate log row), fetch and return the row that already exists.
 *
 * Any other (genuinely transient) failure is retried once before throwing, naming the
 * un-logged usage.
 */
export async function insertGeneration(
  sb: SupabaseClient,
  row: AiGenerationInsertRow,
): Promise<string> {
  let lastError: PostgrestError | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await sb.from('ai_generations').insert(row).select('id').single();
    if (!error) {
      return (data as { id: string }).id;
    }
    if (error.code === RLS_REJECTION_CODE) {
      throw AiAuthzError.fromInsert('ai_generations_insert', error.code, { cause: error });
    }
    if (error.code === UNIQUE_VIOLATION_CODE) {
      const existingId = await fetchGenerationIdByRequestId(sb, row.request_id);
      if (existingId) {
        return existingId;
      }
      // Unique violation but no row visible under this session — shouldn't happen in
      // practice. Fall through and let the generic retry/error path handle it.
    }
    lastError = error;
  }
  throw new AiGatewayError('ai_generations insert failed after retry (usage not logged)', {
    cause: lastError,
  });
}

export async function fetchGenerationIdByRequestId(
  sb: SupabaseClient,
  requestId: string,
): Promise<string | null> {
  const { data, error } = await sb
    .from('ai_generations')
    .select('id')
    .eq('request_id', requestId)
    .maybeSingle();
  if (error || !data) {
    return null;
  }
  return (data as { id: string }).id;
}

export interface AiContentInsertRow {
  school_id: string;
  content_type: string;
  subject_student_id: string | null;
  class_id: string | null;
  body: { text: string };
  status: 'draft';
  authored_by: 'ai';
  ai_generation_id: string;
  prompt_id: string;
  model: string;
}

/**
 * Inserts one ai_content row. A real 42501 throws AiAuthzError (not retried;
 * synchronous path only — service_role bypasses RLS).
 *
 * A unique violation (23505) on ai_generation_id — the natural dedup key this table
 * already carries — means a prior write (a caller-driven retry on the synchronous
 * path, or a re-ingested batch item on the batch path) actually committed while its
 * response was lost. Fetch and return the existing row instead of erroring.
 *
 * Any other failure throws AiContentError — the log row already exists ("log before
 * draft"), so this is retryable by the CALLER without re-calling Claude; it is NOT
 * auto-retried here.
 */
export async function insertContent(
  sb: SupabaseClient,
  row: AiContentInsertRow,
  generationId: string,
): Promise<string> {
  const { data, error } = await sb.from('ai_content').insert(row).select('id').single();
  if (!error) {
    return (data as { id: string }).id;
  }
  if (error.code === RLS_REJECTION_CODE) {
    throw AiAuthzError.fromInsert('ai_content_insert', error.code, { generationId, cause: error });
  }
  if (error.code === UNIQUE_VIOLATION_CODE) {
    const existingId = await fetchContentIdByGenerationId(sb, generationId);
    if (existingId) {
      return existingId;
    }
  }
  throw new AiContentError('ai_content insert failed after a good log', {
    generationId,
    // Spread into a fresh object literal: AiContentInsertRow (a named interface, no
    // index signature) isn't directly assignable to Record<string, unknown>, but a
    // fresh literal built from its own properties is.
    contentPayload: { ...row },
    cause: error,
  });
}

export async function fetchContentIdByGenerationId(
  sb: SupabaseClient,
  generationId: string,
): Promise<string | null> {
  const { data, error } = await sb
    .from('ai_content')
    .select('id')
    .eq('ai_generation_id', generationId)
    .maybeSingle();
  if (error || !data) {
    return null;
  }
  return (data as { id: string }).id;
}
