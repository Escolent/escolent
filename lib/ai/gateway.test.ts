// Tests gateway.ts's behavior with a hand-stubbed Supabase client and a stub Provider —
// zero network, zero Docker, zero API spend. What this file CANNOT prove (and does not
// claim to): that Postgres itself emits 42501/23505 for a real RLS rejection or unique
// violation, or that the ai_content state-machine trigger fires — those need a real
// local stack (plan D8's "honestly deferred" list, same Docker constraint as the
// migration step).
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { run } from './gateway.js';
import { AiAuthzError, AiContentError, AiGatewayError } from './errors.js';
import type { AiRunContext } from './contract.js';
import type { CompleteParams, CompleteResult, Provider } from './provider.js';

// ---------------------------------------------------------------------------------
// Fake Supabase client: a minimal chainable query-builder double. Every non-terminal
// method (select/eq/is/order/limit) is a chainable no-op; insert() records the row;
// the terminal methods (maybeSingle/single) pop the next scripted response for that
// table. This is intentionally not a full mock of @supabase/supabase-js — only the
// chain shapes gateway.ts actually calls.
// ---------------------------------------------------------------------------------
interface ScriptedResponse<T> {
  data: T | null;
  error: { code?: string; message: string } | null;
}

function createFakeSupabase(scripts: Record<string, ScriptedResponse<unknown>[]>) {
  const insertedRows: Record<string, unknown[]> = {};
  const fromCallCounts: Record<string, number> = {};
  const queueIndexes: Record<string, number> = {};

  const client = {
    from(table: string) {
      fromCallCounts[table] = (fromCallCounts[table] ?? 0) + 1;
      const queue = scripts[table] ?? [];

      const builder: Record<string, unknown> = {};
      const chain = () => builder;
      builder.select = chain;
      builder.eq = chain;
      builder.is = chain;
      builder.order = chain;
      builder.limit = chain;
      builder.insert = (row: unknown) => {
        (insertedRows[table] ??= []).push(row);
        return builder;
      };
      const terminal = () => {
        const i = queueIndexes[table] ?? 0;
        queueIndexes[table] = i + 1;
        const resp = queue[Math.min(i, queue.length - 1)];
        if (!resp) throw new Error(`no scripted response for table '${table}', call #${i + 1}`);
        return Promise.resolve(resp);
      };
      builder.maybeSingle = terminal;
      builder.single = terminal;
      return builder;
    },
  };

  return {
    supabase: client as unknown as SupabaseClient,
    insertedRows,
    fromCallCounts,
  };
}

function createStubProvider(overrides: Partial<CompleteResult> = {}) {
  const calls: CompleteParams[] = [];
  const provider: Provider = {
    id: 'stub',
    // Mirrors provider-anthropic.ts's real alias table closely enough for these
    // tests — PROMPT_ROW.model_default is 'claude-haiku', which must resolve the
    // same way it does in production so ctx.model-omitted tests stay meaningful.
    resolveModel(value) {
      if (value === null || value === undefined || value === 'claude-haiku') return 'claude-haiku-4-5';
      return value;
    },
    async complete(p: CompleteParams): Promise<CompleteResult> {
      calls.push(p);
      return {
        output: 'Great progress this term.',
        usage: { inputTokens: 100, outputTokens: 50, cachedTokens: 0 },
        // A simple, deterministic stand-in — these tests assert genRow.cost_usd is
        // self-consistent with result.usage.costUsd (both come from this same call),
        // never an absolute Anthropic-pricing value, so the exact formula doesn't matter.
        costUsd: 100 * 0.000001 + 50 * 0.000005,
        stopReason: 'end_turn',
        ...overrides,
      };
    },
    async submitBatch(): Promise<never> {
      throw new Error('not used in these tests');
    },
    async batchStatus(): Promise<never> {
      throw new Error('not used in these tests');
    },
    // eslint-disable-next-line require-yield -- deliberately throws before yielding
    async *batchResults(): AsyncIterable<never> {
      throw new Error('not used in these tests');
    },
  };
  return { provider, calls };
}

const PROMPT_ROW = {
  id: 'prompt-1',
  version: 3,
  template: 'Write a comment for {{studentName}}.',
  model_default: 'claude-haiku',
  params: { max_words: 100 },
};

// Must be well-formed — gateway.ts now validates ctx.schoolId's shape before anything
// else runs.
const VALID_SCHOOL_ID = '11111111-1111-1111-1111-111111111111';

function makeCtx(supabase: SupabaseClient, overrides: Partial<AiRunContext> = {}): AiRunContext {
  return {
    supabase,
    schoolId: VALID_SCHOOL_ID,
    persist: { contentType: 'report_card_comment', subjectStudentId: 'student-1' },
    ...overrides,
  };
}

describe('run — schoolId validation', () => {
  it('throws immediately on a malformed schoolId, before any Supabase or Claude call', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({});
    const { provider, calls } = createStubProvider();

    await expect(
      run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase, { schoolId: 'not-a-uuid' }), provider),
    ).rejects.toThrow(AiGatewayError);

    expect(fromCallCounts).toEqual({});
    expect(calls).toHaveLength(0);
  });
});

describe('run — pre-flight (C3 step 1)', () => {
  it('throws AiAuthzError before any Claude call when the student is not visible', async () => {
    const { supabase } = createFakeSupabase({
      students: [{ data: null, error: null }],
    });
    const { provider, calls } = createStubProvider();

    // AiAuthzError's constructor is deliberately private (errors.ts) — asserted via
    // instanceof (toBeInstanceOf), not toThrow(ClassRef), which requires a public
    // constructor type.
    await expect(run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider)).rejects.toBeInstanceOf(
      AiAuthzError,
    );
    expect(calls).toHaveLength(0); // no API spend
  });

  it('carries trigger "preflight" and no Postgres code', async () => {
    const { supabase } = createFakeSupabase({ students: [{ data: null, error: null }] });
    const { provider } = createStubProvider();

    const err = await run('report_card.comment', {}, makeCtx(supabase), provider).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiAuthzError);
    expect((err as AiAuthzError).trigger).toBe('preflight');
    expect((err as AiAuthzError).code).toBeUndefined();
  });

  it('is skipped when ctx.persist has no subjectStudentId', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
    });
    const { provider } = createStubProvider();

    const result = await run(
      'parent_message.draft',
      { studentName: 'Alice' },
      makeCtx(supabase, { persist: undefined }),
      provider,
    );

    expect(fromCallCounts.students).toBeUndefined();
    expect(result.contentId).toBeUndefined(); // no persist -> no ai_content insert
  });
});

describe('run — prompt resolution (C3 step 2, corrected)', () => {
  it('finds the school override on the first (parameterized) query and never queries the global default', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
      ai_content: [{ data: { id: 'content-1' }, error: null }],
    });
    const { provider } = createStubProvider();

    await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider);

    expect(fromCallCounts.prompts).toBe(1); // school-override query found it; no fallback query
  });

  it('falls back to the global default when no school override exists', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [
        { data: null, error: null }, // school-override query: none
        { data: PROMPT_ROW, error: null }, // global-default query: found
      ],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
      ai_content: [{ data: { id: 'content-1' }, error: null }],
    });
    const { provider } = createStubProvider();

    const result = await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider);

    expect(fromCallCounts.prompts).toBe(2); // school-override query, then the global fallback
    expect(result.generationId).toBe('gen-1');
  });

  it('throws when neither the school override nor the global default exists', async () => {
    const { supabase } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [
        { data: null, error: null },
        { data: null, error: null },
      ],
    });
    const { provider } = createStubProvider();

    await expect(run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider)).rejects.toThrow(
      /no active prompt/,
    );
  });
});

describe('run — ai_generations insert (C6 RLS-rejection row)', () => {
  it('a forged schoolId (42501) throws AiAuthzError and is NEVER retried', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } }],
    });
    const { provider } = createStubProvider();

    const err = await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider).catch(
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(AiAuthzError);
    expect((err as AiAuthzError).trigger).toBe('ai_generations_insert');
    expect((err as AiAuthzError).code).toBe('42501');
    expect(fromCallCounts.ai_generations).toBe(1); // exactly one attempt — never retried
  });

  it('a transient (non-RLS) error is retried once, then throws AiGatewayError', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [
        { data: null, error: { message: 'connection reset' } },
        { data: null, error: { message: 'connection reset' } },
      ],
    });
    const { provider } = createStubProvider();

    await expect(run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider)).rejects.toThrow(
      AiGatewayError,
    );
    expect(fromCallCounts.ai_generations).toBe(2); // one retry
  });

  it('a unique violation (23505) on request_id resolves to the already-committed row instead of erroring or duplicating', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [
        // Attempt 1: the insert actually committed, but this response looks like a
        // failure (the exact race request_id exists to guard against).
        { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "ai_generations_request_id_uidx"' } },
        // The fetch-by-request_id call that follows: the row that already exists.
        { data: { id: 'gen-1' }, error: null },
      ],
    });
    const { provider } = createStubProvider();

    const result = await run(
      'parent_message.draft',
      { studentName: 'Alice' },
      makeCtx(supabase, { persist: undefined }),
      provider,
    );

    expect(result.generationId).toBe('gen-1');
    // Two calls to the table: the failed insert attempt, then the fetch-by-request_id —
    // NOT a second insert attempt (never a duplicated log row).
    expect(fromCallCounts.ai_generations).toBe(2);
  });
});

describe('run — happy path (C3 steps 7-8)', () => {
  it('writes ai_generations status=ok (with a request_id), ai_content status=draft, correct cost_usd', async () => {
    const { supabase, insertedRows } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
      ai_content: [{ data: { id: 'content-1' }, error: null }],
    });
    const { provider } = createStubProvider();

    const result = await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider);

    expect(result.generationId).toBe('gen-1');
    expect(result.contentId).toBe('content-1');

    const genRow = insertedRows.ai_generations?.[0] as Record<string, unknown>;
    expect(genRow.status).toBe('ok');
    expect(typeof genRow.request_id).toBe('string');
    expect((genRow.request_id as string).length).toBeGreaterThan(0);
    expect(genRow.cost_usd).toBeCloseTo(result.usage.costUsd, 6);

    const contentRow = insertedRows.ai_content?.[0] as Record<string, unknown>;
    expect(contentRow.status).toBe('draft');
    expect(contentRow.ai_generation_id).toBe('gen-1');
    expect(contentRow.school_id).toBe(VALID_SCHOOL_ID);
  });
});

describe('run — ai_content insert (C6)', () => {
  it('a 42501 on ai_content throws AiAuthzError carrying generationId', async () => {
    const { supabase } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
      ai_content: [{ data: null, error: { code: '42501', message: 'RLS' } }],
    });
    const { provider } = createStubProvider();

    const err = await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AiAuthzError);
    expect((err as AiAuthzError).trigger).toBe('ai_content_insert');
    expect((err as AiAuthzError).generationId).toBe('gen-1');
  });

  it('a non-RLS failure throws AiContentError carrying generationId + the exact row, and is NOT retried', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
      ai_content: [{ data: null, error: { message: 'connection reset' } }],
    });
    const { provider } = createStubProvider();

    const err = await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AiContentError);
    expect((err as AiContentError).generationId).toBe('gen-1');
    expect((err as AiContentError).contentPayload.status).toBe('draft');
    expect(fromCallCounts.ai_content).toBe(1); // not auto-retried — the caller's to retry
  });

  it('a unique violation (23505) on ai_generation_id resolves to the already-committed row instead of erroring or duplicating', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
      ai_content: [
        { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "ai_content_ai_generation_id_uidx"' } },
        { data: { id: 'content-1' }, error: null },
      ],
    });
    const { provider } = createStubProvider();

    const result = await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider);

    expect(result.contentId).toBe('content-1');
    expect(fromCallCounts.ai_content).toBe(2); // the failed insert, then the fetch-by-generation_id
  });
});

describe('run — refusal / empty output (C6)', () => {
  it('logs status=error and throws, without ever attempting an ai_content insert', async () => {
    const { supabase, insertedRows, fromCallCounts } = createFakeSupabase({
      students: [{ data: { id: 'student-1' }, error: null }],
      prompts: [{ data: PROMPT_ROW, error: null }],
      ai_generations: [{ data: { id: 'gen-1' }, error: null }],
    });
    const { provider } = createStubProvider({ stopReason: 'refusal', output: '' });

    const err = await run('report_card.comment', { studentName: 'Alice' }, makeCtx(supabase), provider).catch(
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(AiGatewayError);
    expect((err as AiGatewayError).generationId).toBe('gen-1');
    expect(fromCallCounts.ai_content).toBeUndefined(); // never attempted

    const genRow = insertedRows.ai_generations?.[0] as Record<string, unknown>;
    expect(genRow.status).toBe('error');
    expect(genRow.output).toBeNull();
  });
});
