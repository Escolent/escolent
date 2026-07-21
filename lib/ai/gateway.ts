// Escolent AI gateway — the synchronous path (plan C3, C6, D7). MUST NOT import db.ts
// (the service_role factory — batch-only) or '@anthropic-ai/sdk' directly.
import { randomUUID } from 'node:crypto';
import { AiAuthzError, AiGatewayError } from './errors.js';
import { cost, resolveModel } from './model.js';
import type { Provider } from './provider.js';
import { render } from './render.js';
import { insertContent, insertGeneration, resolvePrompt } from './store.js';
import type { AiTask } from './tasks.js';
import type { AiRunContext, AiRunResult } from './contract.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
 * NOT what makes the prompt-resolution query safe (see store.ts's resolvePrompt for
 * that) — it exists so a malformed value fails immediately with a clear message
 * instead of a confusing downstream Postgres type-cast error.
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

  // STEP 2 — resolve the prompt (plan C3 step 2, corrected — see store.ts).
  const prompt = await resolvePrompt(sb, task, ctx.schoolId);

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
