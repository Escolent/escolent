// Tests batch.ts's behavior with a hand-stubbed Supabase client and a stub Provider —
// zero network, zero Docker, zero API spend. What this file CANNOT prove (and does not
// claim to): that Postgres itself emits 42501/23505 for a real RLS rejection or unique
// violation on ai_batch_runs, that the atomic claim UPDATE actually serializes two
// concurrent Postgres sessions (this file simulates the OUTCOME of that race, not
// Postgres's own locking), or that a >256MB request is rejected by the real Anthropic
// API — all Docker/network-gated, same constraint as gateway.test.ts and the migration
// steps.
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ingestBatch, scheduleBatchRun, submitBatch } from './batch.js';
import { AiAuthzError, AiGatewayError } from './errors.js';
import type { ScheduleBatchContext } from './contract.js';
import type { BatchRequestItem, BatchResultItem, BatchStatus, Provider } from './provider.js';

// ---------------------------------------------------------------------------------
// Fake Supabase client — same architecture as gateway.test.ts's, extended with
// .update()/.is()/.range() chain support and .auth.getUser(), and made "thenable" so
// `await builder` resolves even when a query ends on .update().eq() with no explicit
// .single()/.maybeSingle() call (matching real supabase-js query builders, which are
// themselves thenable).
// ---------------------------------------------------------------------------------
interface ScriptedResponse<T> {
  data: T | null;
  error: { code?: string; message: string } | null;
}

function createFakeSupabase(
  scripts: Record<string, ScriptedResponse<unknown>[]>,
  authUser: { id: string } | null = { id: 'staff-user-1' },
) {
  const insertedRows: Record<string, unknown[]> = {};
  const updatedRows: Record<string, unknown[]> = {};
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
      builder.range = chain;
      builder.insert = (row: unknown) => {
        (insertedRows[table] ??= []).push(row);
        return builder;
      };
      builder.update = (row: unknown) => {
        (updatedRows[table] ??= []).push(row);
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
      // Real supabase-js query builders are themselves thenable — `await
      // sb.from(t).update(row).eq('id', x)` resolves without an explicit terminal
      // call. Mirror that here.
      builder.then = (
        onfulfilled?: (value: ScriptedResponse<unknown>) => unknown,
        onrejected?: (reason: unknown) => unknown,
      ) => terminal().then(onfulfilled, onrejected);
      return builder;
    },
    auth: {
      getUser: async () =>
        authUser ? { data: { user: authUser }, error: null } : { data: { user: null }, error: { message: 'no session' } },
    },
  };

  return {
    supabase: client as unknown as SupabaseClient,
    insertedRows,
    updatedRows,
    fromCallCounts,
  };
}

/** Splits an already-built array into PAGE_SIZE=1000 scripted pages, matching batch.ts's own paging. */
function paginatedRows<T>(all: T[]): ScriptedResponse<T[]>[] {
  const pages: ScriptedResponse<T[]>[] = [];
  for (let i = 0; i < all.length; i += 1000) {
    pages.push({ data: all.slice(i, i + 1000), error: null });
  }
  if (pages.length === 0 || all.length % 1000 === 0) {
    pages.push({ data: [], error: null }); // an exact multiple of 1000 needs a final short page to terminate
  }
  return pages;
}

function createStubBatchProvider(overrides: {
  submitBatchResult?: { batchId: string };
  batchStatus?: BatchStatus;
  batchResults?: BatchResultItem[];
} = {}) {
  const submitBatchCalls: BatchRequestItem[][] = [];
  const provider: Provider = {
    async complete() {
      throw new Error('complete() not used in batch tests');
    },
    async submitBatch(items: BatchRequestItem[]) {
      submitBatchCalls.push(items);
      return overrides.submitBatchResult ?? { batchId: 'anthropic-batch-1' };
    },
    async batchStatus() {
      return (
        overrides.batchStatus ?? {
          processingStatus: 'ended',
          counts: { processing: 0, succeeded: 0, errored: 0, canceled: 0, expired: 0 },
        }
      );
    },
    async *batchResults() {
      for (const item of overrides.batchResults ?? []) {
        yield item;
      }
    },
  };
  return { provider, submitBatchCalls };
}

const SIMPLE_PROMPT_ROW = {
  id: 'prompt-1',
  version: 1,
  template: 'Comment for {{student_name}} in {{subject}}.',
  model_default: 'claude-haiku',
  params: { max_words: 80 },
};

// Shaped like the REAL seeded report_card.comment prompt (20260718120700_seed_prompts.sql)
// — needs teacher_notes, which this generic mechanism has no source for.
const REAL_SHAPED_PROMPT_ROW = {
  id: 'prompt-2',
  version: 1,
  template: 'For {{student_name}}, subject {{subject}}. Notes: {{teacher_notes}}',
  model_default: 'claude-haiku',
  params: { max_words: 80 },
};

const VALID_SCHOOL_ID = '11111111-1111-1111-1111-111111111111';

const PENDING_RUN_ROW = {
  id: 'run-1',
  batch_id: null,
  school_id: VALID_SCHOOL_ID,
  task: 'report_card.comment' as const,
  prompt_id: 'prompt-1',
  prompt_version: 1,
  status: 'pending' as const,
};

const CLAIMED_OK = { data: { id: 'run-1' }, error: null };
const UPDATE_OK = { data: null, error: null };

describe('scheduleBatchRun', () => {
  function ctx(supabase: SupabaseClient): ScheduleBatchContext {
    return { supabase, schoolId: VALID_SCHOOL_ID };
  }

  it('resolves the prompt, then inserts one ai_batch_runs row with requested_by from auth.getUser()', async () => {
    const { supabase, insertedRows } = createFakeSupabase(
      {
        prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
        ai_batch_runs: [{ data: { id: 'run-1' }, error: null }],
      },
      { id: 'staff-user-1' },
    );

    const result = await scheduleBatchRun('report_card.comment', ctx(supabase));

    expect(result.runId).toBe('run-1');
    const row = insertedRows.ai_batch_runs?.[0] as Record<string, unknown>;
    expect(row.school_id).toBe(VALID_SCHOOL_ID);
    expect(row.task).toBe('report_card.comment');
    expect(row.prompt_id).toBe('prompt-1');
    expect(row.prompt_version).toBe(1);
    expect(row.requested_by).toBe('staff-user-1');
  });

  it('a 42501 on the ai_batch_runs insert throws AiAuthzError with trigger ai_batch_runs_insert, never retried', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
      ai_batch_runs: [{ data: null, error: { code: '42501', message: 'RLS' } }],
    });

    const err = await scheduleBatchRun('report_card.comment', ctx(supabase)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiAuthzError);
    expect((err as AiAuthzError).trigger).toBe('ai_batch_runs_insert');
    expect(fromCallCounts.ai_batch_runs).toBe(1);
  });

  it('throws before any insert attempt when ctx.supabase has no authenticated user', async () => {
    const { supabase, insertedRows } = createFakeSupabase(
      { prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }] },
      null,
    );

    await expect(scheduleBatchRun('report_card.comment', ctx(supabase))).rejects.toThrow(AiGatewayError);
    expect(insertedRows.ai_batch_runs).toBeUndefined();
  });
});

describe('submitBatch', () => {
  it('is idempotent: a run that already has a batch_id returns it without calling provider.submitBatch or attempting a claim', async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      ai_batch_runs: [{ data: { ...PENDING_RUN_ROW, batch_id: 'already-submitted', status: 'submitted' }, error: null }],
    });
    const { provider, submitBatchCalls } = createStubBatchProvider();

    const result = await submitBatch('run-1', supabase, provider);

    expect(result.batchId).toBe('already-submitted');
    expect(submitBatchCalls).toHaveLength(0);
    expect(fromCallCounts.ai_batch_runs).toBe(1); // only the initial fetch — no claim attempted
  });

  it("throws immediately, without claiming, when status is already 'submitting' with no batch_id", async () => {
    const { supabase, fromCallCounts } = createFakeSupabase({
      ai_batch_runs: [{ data: { ...PENDING_RUN_ROW, status: 'submitting' }, error: null }],
    });
    const { provider } = createStubBatchProvider();

    await expect(submitBatch('run-1', supabase, provider)).rejects.toThrow(/already 'submitting'/);
    expect(fromCallCounts.ai_batch_runs).toBe(1);
  });

  it('a concurrent claim (the atomic UPDATE matches zero rows) throws instead of double-submitting', async () => {
    // The claim is now taken as late as possible (immediately before the Anthropic
    // call), so reaching it requires the prompt/fan-out work to succeed first.
    const { supabase } = createFakeSupabase({
      ai_batch_runs: [
        { data: PENDING_RUN_ROW, error: null }, // fetchBatchRun: still 'pending' as we read it
        { data: null, error: null }, // the claim UPDATE matched nothing -- someone else claimed it first
      ],
      prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
      students: [{ data: [{ id: 'student-1', first_name: 'Alice', last_name: 'A' }], error: null }],
      enrolments: [{ data: [{ student_id: 'student-1', class_id: 'class-math' }], error: null }],
      classes: [{ data: [{ id: 'class-math', subject: 'Math' }], error: null }],
    });
    const { provider, submitBatchCalls } = createStubBatchProvider();

    await expect(submitBatch('run-1', supabase, provider)).rejects.toThrow(/claimed by a concurrent submission/);
    expect(submitBatchCalls).toHaveLength(0); // never reached Anthropic
  });

  it(
    'a pre-claim failure (empty roster) leaves the row untouched at "pending", never stranded at ' +
      "'submitting' — the regression a first draft of this fix introduced, caught in review",
    async () => {
      const { supabase, updatedRows } = createFakeSupabase({
        ai_batch_runs: [{ data: PENDING_RUN_ROW, error: null }],
        prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
        students: [{ data: [], error: null }],
        enrolments: [{ data: [], error: null }],
        classes: [{ data: [], error: null }],
      });
      const { provider } = createStubBatchProvider();

      await expect(submitBatch('run-1', supabase, provider)).rejects.toThrow(/no \(student, subject\) pairs/);

      // The claim UPDATE must never have been attempted — this row is exactly as
      // retryable as if submitBatch had never been called.
      expect(updatedRows.ai_batch_runs).toBeUndefined();
    },
  );

  it('fans out over (student, class) pairs, encodes custom_id on classId (not subject), and records batch_id', async () => {
    const { supabase, updatedRows } = createFakeSupabase({
      ai_batch_runs: [{ data: PENDING_RUN_ROW, error: null }, CLAIMED_OK, UPDATE_OK],
      prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
      students: [
        {
          data: [
            { id: 'student-1', first_name: 'Alice', last_name: 'A' },
            { id: 'student-2', first_name: 'Bob', last_name: 'B' },
          ],
          error: null,
        },
      ],
      enrolments: [
        {
          data: [
            { student_id: 'student-1', class_id: 'class-math' },
            { student_id: 'student-2', class_id: 'class-science' },
          ],
          error: null,
        },
      ],
      classes: [
        {
          data: [
            { id: 'class-math', subject: 'Math' },
            { id: 'class-science', subject: 'Science' },
          ],
          error: null,
        },
      ],
    });
    const { provider, submitBatchCalls } = createStubBatchProvider({ submitBatchResult: { batchId: 'batch-xyz' } });

    const result = await submitBatch('run-1', supabase, provider);

    expect(result.batchId).toBe('batch-xyz');
    expect(submitBatchCalls).toHaveLength(1);
    const items = submitBatchCalls[0]!;
    expect(items).toHaveLength(2);
    expect(items.map((i) => i.customId).sort()).toEqual([
      'run-1:student-1:class-math',
      'run-1:student-2:class-science',
    ]);
    expect(items[0]!.user).toMatch(/Alice|Bob/);

    const updated = updatedRows.ai_batch_runs?.[1] as Record<string, unknown>; // [0] is the claim, [1] is this
    expect(updated.batch_id).toBe('batch-xyz');
    expect(updated.status).toBe('submitted');
  });

  it('does NOT collide two same-subject classes for one student (the S1 bug this fixes)', async () => {
    const { supabase } = createFakeSupabase({
      ai_batch_runs: [{ data: PENDING_RUN_ROW, error: null }, CLAIMED_OK, UPDATE_OK],
      prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
      students: [{ data: [{ id: 'student-1', first_name: 'Alice', last_name: 'A' }], error: null }],
      enrolments: [
        {
          data: [
            { student_id: 'student-1', class_id: 'class-english-lang' },
            { student_id: 'student-1', class_id: 'class-english-lit' },
          ],
          error: null,
        },
      ],
      classes: [
        {
          data: [
            { id: 'class-english-lang', subject: 'English' },
            { id: 'class-english-lit', subject: 'English' }, // same subject string, DIFFERENT class
          ],
          error: null,
        },
      ],
    });
    const { provider, submitBatchCalls } = createStubBatchProvider();

    await submitBatch('run-1', supabase, provider);

    const items = submitBatchCalls[0]!;
    expect(items).toHaveLength(2);
    // Two DISTINCT custom_ids for the same student+subject, because they key on classId.
    expect(new Set(items.map((i) => i.customId)).size).toBe(2);
  });

  it('throws before any Anthropic call when the resolved prompt needs data this mechanism cannot supply (the honest limitation)', async () => {
    const { supabase, updatedRows } = createFakeSupabase({
      ai_batch_runs: [{ data: { ...PENDING_RUN_ROW, prompt_id: 'prompt-2' }, error: null }],
      prompts: [{ data: REAL_SHAPED_PROMPT_ROW, error: null }],
      students: [{ data: [{ id: 'student-1', first_name: 'Alice', last_name: 'A' }], error: null }],
      enrolments: [{ data: [{ student_id: 'student-1', class_id: 'class-math' }], error: null }],
      classes: [{ data: [{ id: 'class-math', subject: 'Math' }], error: null }],
    });
    const { provider, submitBatchCalls } = createStubBatchProvider();

    await expect(submitBatch('run-1', supabase, provider)).rejects.toThrow(/teacher_notes/);
    expect(submitBatchCalls).toHaveLength(0); // no Anthropic spend
    // render() throws before the claim is ever attempted — this run stays exactly as
    // retryable as if submitBatch had never been called (the real, seeded
    // report_card.comment prompt hits this on its very first production run — see
    // this file's header — so this must never strand the row).
    expect(updatedRows.ai_batch_runs).toBeUndefined();
  });

  it(
    'paginates a roster larger than one page AND refuses (before any Anthropic call) once it exceeds the ' +
      "provider's request-count limit (S3 + S4 together)",
    async () => {
      const BIG_COUNT = 100_001; // one over Anthropic's 100,000-request batch cap
      const bigStudents = Array.from({ length: BIG_COUNT }, (_, i) => ({
        id: `student-${i}`,
        first_name: 'S',
        last_name: `${i}`,
      }));
      const bigEnrolments = Array.from({ length: BIG_COUNT }, (_, i) => ({
        student_id: `student-${i}`,
        class_id: 'class-1',
      }));

      const { supabase, fromCallCounts, updatedRows } = createFakeSupabase({
        ai_batch_runs: [{ data: PENDING_RUN_ROW, error: null }],
        prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
        students: paginatedRows(bigStudents),
        enrolments: paginatedRows(bigEnrolments),
        classes: [{ data: [{ id: 'class-1', subject: 'Math' }], error: null }],
      });
      const { provider, submitBatchCalls } = createStubBatchProvider();

      await expect(submitBatch('run-1', supabase, provider)).rejects.toThrow(/exceeds Anthropic's 100000-request/);
      expect(submitBatchCalls).toHaveLength(0); // refused before any Anthropic spend
      expect(updatedRows.ai_batch_runs).toBeUndefined(); // never claimed — row stays retryable

      // Proves pagination actually walked every page rather than silently
      // truncating: 100,001 rows = 100 full pages of 1000 + one naturally-short
      // final page of 1 (which itself terminates the loop, being < PAGE_SIZE).
      expect(fromCallCounts.students).toBe(101);
      expect(fromCallCounts.enrolments).toBe(101);
    },
  );
});

describe('ingestBatch', () => {
  const RUN_ROW = {
    id: 'run-1',
    batch_id: 'batch-xyz',
    school_id: VALID_SCHOOL_ID,
    task: 'report_card.comment' as const,
    prompt_id: 'prompt-1',
    prompt_version: 1,
    status: 'submitted' as const,
  };
  const CLASSES_FOR_INGEST = [{ data: [{ id: 'class-math', subject: 'Math' }, { id: 'class-science', subject: 'Science' }], error: null }];

  it('is idempotent: a run already marked ingested is a no-op and never calls batchStatus/batchResults', async () => {
    const { supabase } = createFakeSupabase({
      ai_batch_runs: [{ data: { ...RUN_ROW, status: 'ingested' }, error: null }],
    });
    const { provider } = createStubBatchProvider();
    let batchStatusCalled = false;
    provider.batchStatus = async () => {
      batchStatusCalled = true;
      return { processingStatus: 'ended', counts: { processing: 0, succeeded: 0, errored: 0, canceled: 0, expired: 0 } };
    };

    const result = await ingestBatch('run-1', supabase, provider);

    expect(result).toEqual({ generations: 0, drafts: 0 });
    expect(batchStatusCalled).toBe(false);
  });

  it('is a no-op (not an error) when the batch has not ended yet', async () => {
    const { supabase } = createFakeSupabase({
      ai_batch_runs: [{ data: RUN_ROW, error: null }],
    });
    const { provider } = createStubBatchProvider({
      batchStatus: { processingStatus: 'in_progress', counts: { processing: 5, succeeded: 0, errored: 0, canceled: 0, expired: 0 } },
    });

    const result = await ingestBatch('run-1', supabase, provider);
    expect(result).toEqual({ generations: 0, drafts: 0 });
  });

  it('processes succeeded/errored/mismatched items correctly and marks the run ingested', async () => {
    const { supabase, insertedRows, updatedRows } = createFakeSupabase({
      ai_batch_runs: [{ data: RUN_ROW, error: null }, UPDATE_OK],
      prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
      classes: CLASSES_FOR_INGEST,
      students: [
        // succeeded item's student — same school
        { data: { id: 'student-1', school_id: VALID_SCHOOL_ID, first_name: 'Alice', last_name: 'A' }, error: null },
        // errored item's student (irrelevant, but still looked up)
        { data: { id: 'student-2', school_id: VALID_SCHOOL_ID, first_name: 'Bob', last_name: 'B' }, error: null },
        // mismatched item's student — DIFFERENT school than the run
        { data: { id: 'student-3', school_id: '99999999-9999-9999-9999-999999999999', first_name: 'Eve', last_name: 'E' }, error: null },
      ],
      ai_generations: [
        { data: { id: 'gen-1' }, error: null },
        { data: { id: 'gen-2' }, error: null },
        { data: { id: 'gen-3' }, error: null },
      ],
      ai_content: [{ data: { id: 'content-1' }, error: null }],
    });
    const { provider } = createStubBatchProvider({
      batchStatus: { processingStatus: 'ended', counts: { processing: 0, succeeded: 1, errored: 1, canceled: 0, expired: 0 } },
      batchResults: [
        {
          customId: 'run-1:student-1:class-math',
          status: 'succeeded',
          output: 'Great progress.',
          usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0 },
          stopReason: 'end_turn',
        },
        { customId: 'run-1:student-2:class-science', status: 'errored' },
        {
          customId: 'run-1:student-3:class-math',
          status: 'succeeded',
          output: 'Should not be drafted.',
          usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0 },
          stopReason: 'end_turn',
        },
      ],
    });

    const result = await ingestBatch('run-1', supabase, provider);

    expect(result).toEqual({ generations: 3, drafts: 1 }); // only student-1 succeeds AND matches the school

    const genRows = insertedRows.ai_generations as Record<string, unknown>[];
    expect(genRows).toHaveLength(3);
    expect(genRows[0]!.status).toBe('ok');
    expect(genRows[1]!.status).toBe('error'); // errored item
    expect(genRows[2]!.status).toBe('error'); // school mismatch, even though Anthropic said "succeeded"

    expect(insertedRows.ai_content).toHaveLength(1); // only the genuinely-succeeded, same-school item
    const contentRow = insertedRows.ai_content![0] as Record<string, unknown>;
    expect(contentRow.class_id).toBe('class-math'); // resolved from custom_id, not left null

    const runUpdate = updatedRows.ai_batch_runs?.[0] as Record<string, unknown>;
    expect(runUpdate.status).toBe('ingested');
    expect(runUpdate.ingested_at).toBeTruthy();
  });

  it('ignores a result item whose custom_id belongs to a different run', async () => {
    const { supabase, insertedRows } = createFakeSupabase({
      ai_batch_runs: [{ data: RUN_ROW, error: null }, UPDATE_OK],
      prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
      classes: CLASSES_FOR_INGEST,
    });
    const { provider } = createStubBatchProvider({
      batchStatus: { processingStatus: 'ended', counts: { processing: 0, succeeded: 1, errored: 0, canceled: 0, expired: 0 } },
      batchResults: [
        {
          customId: 'some-other-run:student-9:class-math',
          status: 'succeeded',
          output: 'x',
          usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
          stopReason: 'end_turn',
        },
      ],
    });

    const result = await ingestBatch('run-1', supabase, provider);
    expect(result).toEqual({ generations: 0, drafts: 0 });
    expect(insertedRows.ai_generations).toBeUndefined();
  });

  it('a poison item that fails to WRITE (not a provider-side error) does not abort the rest of the run (the W1 fix)', async () => {
    const { supabase, insertedRows, updatedRows } = createFakeSupabase({
      ai_batch_runs: [{ data: RUN_ROW, error: null }, UPDATE_OK],
      prompts: [{ data: SIMPLE_PROMPT_ROW, error: null }],
      classes: CLASSES_FOR_INGEST,
      students: [
        { data: { id: 'student-1', school_id: VALID_SCHOOL_ID, first_name: 'Alice', last_name: 'A' }, error: null },
        { data: { id: 'student-2', school_id: VALID_SCHOOL_ID, first_name: 'Bob', last_name: 'B' }, error: null },
      ],
      ai_generations: [
        { data: { id: 'gen-1' }, error: null }, // first item's log write succeeds
        { data: { id: 'gen-2' }, error: null }, // second item's log write succeeds
      ],
      // First item's ai_content insert fails unexpectedly (non-RLS, non-unique-violation);
      // second item's ai_content insert succeeds normally.
      ai_content: [
        { data: null, error: { message: 'connection reset' } },
        { data: { id: 'content-2' }, error: null },
      ],
    });
    const { provider } = createStubBatchProvider({
      batchStatus: { processingStatus: 'ended', counts: { processing: 0, succeeded: 2, errored: 0, canceled: 0, expired: 0 } },
      batchResults: [
        {
          customId: 'run-1:student-1:class-math',
          status: 'succeeded',
          output: 'Poisoned item — write will fail.',
          usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 },
          stopReason: 'end_turn',
        },
        {
          customId: 'run-1:student-2:class-science',
          status: 'succeeded',
          output: 'Healthy item.',
          usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 },
          stopReason: 'end_turn',
        },
      ],
    });

    const result = await ingestBatch('run-1', supabase, provider);

    // The poisoned item isn't COUNTED (its ai_content insert threw, caught by the
    // per-item try/catch), but the run still completes and the healthy second item
    // is drafted — the whole run is not aborted by one item's write failure. Its
    // ai_generations row (gen-1, status='ok') was still genuinely written before the
    // later ai_content failure — a documented, accepted undercount (batch.ts's own
    // comment: "not counted in generations/drafts... if a log row was written before
    // the failure, it still exists"), not a claim that nothing happened for it.
    expect(result).toEqual({ generations: 1, drafts: 1 });
    expect(insertedRows.ai_generations).toHaveLength(2); // both attempted; gen-1's write itself succeeded
    expect(insertedRows.ai_content).toHaveLength(2); // both ATTEMPTED — the fake records attempts, not successes
    const successfulContent = insertedRows.ai_content![1] as Record<string, unknown>;
    expect(successfulContent.subject_student_id).toBe('student-2'); // only the healthy item actually drafted
    const runUpdate = updatedRows.ai_batch_runs?.[0] as Record<string, unknown>;
    expect(runUpdate.status).toBe('ingested'); // the run still finishes despite the poisoned item
  });
});
