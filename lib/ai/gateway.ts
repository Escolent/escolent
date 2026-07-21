// Escolent AI gateway — the synchronous path (plan C3, C6, D7). MUST NOT import db.ts
// (the service_role factory — step 3, batch-only) or '@anthropic-ai/sdk' directly.
import { randomUUID } from 'node:crypto';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { AiAuthzError, AiContentError, AiGatewayError } from './errors.js';
import { cost, resolveModel } from './model.js';
import type { Provider } from './provider.js';
import { render } from './render.js';
import type { AiTask } from './tasks.js';
import type { AiRunContext, AiRunResult } from './contract.js';

/** Postgres SQLSTATE for insufficient_privilege — what an RLS WITH CHECK rejection raises. */
const RLS_REJECTION_CODE = '42501';
/** Postgres SQLSTATE for unique_violation — a retry landing on a row that already exists. */
const UNIQUE_VIOLATION_CODE = '23505';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PromptRow {
  id: string;
  version: number;
  template: string;
  model_default: string | null;
  params: { max_words?: number; audience?: string } | null;
}

interface AiGenerationInsertRow {
  /**
   * Idempotency key — generated ONCE per run() call, before the retry loop, and
   * reused verbatim across every attempt. This is what lets insertGeneration tell
   * "the earlier attempt actually committed, its response was just lost" apart from
   * "this genuinely never happened" — see 20260721100000_ai_log_idempotency_keys.sql.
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
  status: 'ok' | 'error';
}

interface AiContentInsertRow {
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

function buildSystemFooter(params: { max_words?: number; audience?: string }): string {
  const parts: string[] = [];
  if (params.audience) parts.push(`Audience: ${params.audience}.`);
  if (params.max_words) parts.push(`Keep the response under ${params.max_words} words.`);
  return parts.join(' ');
}

/**
 * ctx.schoolId is a boundary value (CLAUDE.md: "only validate at system boundaries") —
 * ai.run() is the single chokepoint non-negotiable #3 describes, so it's treated as
 * untrusted shape here regardless of what today's one caller happens to do. This is
 * NOT what makes the prompt-resolution query safe (see the two-query rewrite in STEP
 * 2 below for that) — it exists so a malformed value fails immediately with a clear
 * message instead of a confusing downstream Postgres type-cast error.
 */
function assertWellFormedSchoolId(schoolId: string): void {
  if (!UUID_PATTERN.test(schoolId)) {
    throw new AiGatewayError(`ctx.schoolId is not a well-formed UUID: '${schoolId}'`);
  }
}

export async function run(
  task: AiTask,
  input: Record<string, string>,
  ctx: AiRunContext,
  provider: Provider,
): Promise<AiRunResult> {
  const sb = ctx.supabase;

  assertWellFormedSchoolId(ctx.schoolId);

  // ---------------------------------------------------------------------------------
  // STEP 1 — pre-flight RLS check (plan C3 step 1). A single indexed-PK read through
  // the actor's OWN authenticated client — RLS-protected the same as any other student
  // read. Zero rows back means the actor cannot see this student, so we throw BEFORE
  // spending anything on Claude. Skipped when there's no single subject row.
  // ---------------------------------------------------------------------------------
  const subjectStudentId = ctx.persist?.subjectStudentId;
  if (subjectStudentId) {
    const { data, error } = await sb
      .from('students')
      .select('id')
      .eq('id', subjectStudentId)
      .maybeSingle();
    if (error) {
      throw new AiGatewayError('pre-flight read of students failed', { cause: error });
    }
    if (!data) {
      throw AiAuthzError.preflight(subjectStudentId);
    }
  }

  // ---------------------------------------------------------------------------------
  // STEP 2 — resolve the prompt (plan C3 step 2, corrected). Two safely-parameterized
  // queries instead of one templated `.or()` string. PostgREST's `.or()` takes a raw
  // filter-expression string by design and does not escape it — splicing ctx.schoolId
  // into one, however unlikely to matter given RLS still gates every row returned,
  // left a "wrong prompt selected" class of bug on the table for any actor who is a
  // legitimate member of more than one school. `.eq()`/`.is()` serialize the value as
  // a parameter, never as a string splice, which removes the hazard structurally
  // rather than trusting a validation guard to never be forgotten later.
  // ---------------------------------------------------------------------------------
  let prompt: PromptRow | null = null;
  {
    const { data, error } = await sb
      .from('prompts')
      .select('id, version, template, model_default, params')
      .eq('key', task)
      .eq('is_active', true)
      .eq('school_id', ctx.schoolId)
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

  // STEP 3 — resolve the model (fail-closed; plan C3 step 3).
  const model = resolveModel(ctx.model ?? prompt.model_default);

  // STEP 4 — render the template + build the deterministic system footer.
  const params = prompt.params ?? {};
  const user = render(prompt.template, input);
  const system = buildSystemFooter(params);
  // Heuristic (~1.5 tokens/word + margin), not load-bearing — plan D6.
  const maxTokens = Math.ceil((params.max_words ?? 200) * 2);

  // STEP 5 — call Claude (non-streaming; plan C3 step 5), timed.
  const started = Date.now();
  const completion = await provider.complete({ model, system, user, maxTokens });
  const latencyMs = Date.now() - started;

  // STEP 6 — prompt caching: default off, a no-op on this path (plan C3 step 6).

  const refusedOrEmpty = completion.stopReason === 'refusal' || completion.output.trim() === '';

  // ---------------------------------------------------------------------------------
  // STEP 7 — compute cost, write ai_generations. "Log before draft" / "log before
  // throw" (plan C6): this insert happens before any ai_content write, and before any
  // throw for a refusal/empty result. requestId is generated ONCE here, before
  // insertGeneration's retry loop, and reused across every attempt within it.
  // ---------------------------------------------------------------------------------
  const costUsd = Number(
    cost(
      {
        uncachedInputTokens: completion.usage.inputTokens,
        cacheReadTokens: completion.usage.cacheReadTokens,
        cacheCreationTokens: completion.usage.cacheCreationTokens,
        outputTokens: completion.usage.outputTokens,
      },
      model,
      false,
    ).toFixed(6),
  );

  const requestId = randomUUID();
  const generationId = await insertGeneration(sb, {
    request_id: requestId,
    school_id: ctx.schoolId,
    prompt_id: prompt.id,
    prompt_version: prompt.version,
    task,
    model,
    input,
    output: refusedOrEmpty ? null : { text: completion.output },
    input_tokens: completion.usage.inputTokens,
    output_tokens: completion.usage.outputTokens,
    cost_usd: costUsd,
    latency_ms: latencyMs,
    status: refusedOrEmpty ? 'error' : 'ok',
  });

  if (refusedOrEmpty) {
    // Log written (status='error'); never persist a refused/empty body as a draft (plan C6).
    throw new AiGatewayError('model returned a refusal or empty output', { generationId });
  }

  // ---------------------------------------------------------------------------------
  // STEP 8 — write the draft, if ctx.persist was set. Literally status='draft' — the
  // ai_content_enforce_state_machine trigger would reject anything else even if this
  // application logic regressed.
  // ---------------------------------------------------------------------------------
  let contentId: string | undefined;
  if (ctx.persist) {
    contentId = await insertContent(
      sb,
      {
        school_id: ctx.schoolId,
        content_type: ctx.persist.contentType,
        subject_student_id: ctx.persist.subjectStudentId ?? null,
        class_id: ctx.persist.classId ?? null,
        body: { text: completion.output },
        status: 'draft',
        authored_by: 'ai',
        ai_generation_id: generationId,
        prompt_id: prompt.id,
        model,
      },
      generationId,
    );
  }

  return {
    generationId,
    contentId,
    output: completion.output,
    model,
    usage: {
      inputTokens: completion.usage.inputTokens,
      outputTokens: completion.usage.outputTokens,
      cacheReadTokens: completion.usage.cacheReadTokens,
      cacheCreationTokens: completion.usage.cacheCreationTokens,
      costUsd,
      latencyMs,
    },
  };
}

/**
 * Inserts one ai_generations row. A real Postgres 42501 (the RLS WITH CHECK rejecting
 * ctx.schoolId) throws AiAuthzError immediately, on the FIRST attempt — never retried,
 * per plan C6's rule.
 *
 * A unique violation (23505) on request_id means an EARLIER attempt's insert actually
 * committed while its response was lost — exactly the race request_id exists to
 * guard against. Rather than treating that as a fresh failure (or, worse, silently
 * inserting a duplicate log row), fetch and return the row that already exists.
 *
 * Any other (genuinely transient) failure is retried once before throwing, naming the
 * un-logged usage.
 */
async function insertGeneration(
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
      // practice (same school_id, same RLS as the insert that just failed). Fall
      // through and let the generic retry/error path handle it.
    }
    lastError = error;
  }
  throw new AiGatewayError('ai_generations insert failed after retry (usage not logged)', {
    cause: lastError,
  });
}

async function fetchGenerationIdByRequestId(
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

/**
 * Inserts one ai_content row. A real 42501 throws AiAuthzError (not retried).
 *
 * A unique violation (23505) on ai_generation_id — the natural dedup key this table
 * already carries — means a PRIOR call (this function is not internally looped;
 * "prior call" means a caller-driven retry per plan D3) actually committed while its
 * response was lost. Fetch and return the existing row instead of erroring.
 *
 * Any other failure throws AiContentError — the log row already exists ("log before
 * draft"), so this is retryable by the CALLER without re-calling Claude; it is NOT
 * auto-retried here.
 */
async function insertContent(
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

async function fetchContentIdByGenerationId(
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
