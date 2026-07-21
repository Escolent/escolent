// Escolent AI gateway — the batch path (plan C4, step 3), anchored on ai_batch_runs
// (20260721090000_create_ai_batch_runs.sql). Three functions, three credentials, in
// order — see index.ts for how the public `ai` object binds them:
//
//   scheduleBatchRun (authenticated) → submitBatch (service_role) → ingestBatch (service_role)
//
// scheduleBatchRun is the ONLY place tenant scope is checked against a real, JWT-derived
// identity for this whole path (ai_batch_runs' own WITH CHECK). Every service_role step
// below reads school_id back off the ai_batch_runs row BY PRIMARY KEY, never from a
// parameter threaded through the call chain — see the plan's Part B/C4 for why.
//
// SCOPE (confirmed with the Architect before writing this file): whole-school only.
// scheduleBatchRun takes no caller-supplied item list — ai_batch_runs has no column to
// persist one, and C4's own submit-step description derives the student list from
// school_id alone. submitBatch's fan-out is therefore (student, class) pairs derived
// from currently-open enrolments, not an arbitrary caller-chosen set.
//
// HONEST LIMITATION, worth stating plainly rather than discovering at render() time:
// the seeded report_card.comment template needs {{student_name}}, {{subject}}, AND
// {{teacher_notes}} (20260718120700_seed_prompts.sql) — this schema has no table for
// teacher notes yet. This module supplies only what's genuinely derivable from
// student/enrolment/class records (student_name, subject). It does NOT paper over the
// gap with an empty placeholder (render() would silently accept an empty string as
// "filled," which risks shipping a contentless comment); instead it supplies nothing
// for fields it can't source, so render()'s existing fail-closed behavior throws
// naming exactly what's missing. Wiring real report-card content is a future,
// feature-specific integration — not something the gateway mechanism should invent.
//
// HONEST LIMITATION #2, found in review and deliberately NOT fully solved here:
// Anthropic's Batches API caps a single batch at 100,000 requests / 256 MB. A large
// school (thousands of students × several subjects) can exceed that. Splitting one
// ai_batch_runs row across multiple Anthropic batches needs a schema change
// (ai_batch_runs currently holds exactly one batch_id) — real, deferred, out of scope
// for this step. What this file DOES do: refuse loudly, before spending anything,
// if a run would exceed the limit (assertBatchWithinProviderLimits) — turning a
// silent, confusing 400 from Anthropic into a clear, named error instead.
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AiAuthzError, AiGatewayError } from './errors.js';
import { cost, resolveModel, type ApiModel } from './model.js';
import { render } from './render.js';
import { insertContent, insertGeneration, resolvePrompt, RLS_REJECTION_CODE } from './store.js';
import type { AiTask } from './tasks.js';
import type { BatchRequestItem, BatchResultItem, Provider } from './provider.js';
import type { ScheduleBatchContext } from './contract.js';

// Rough heuristic (~4 chars/token) for "does the shared prefix clear the ~4096-token
// minimum cacheable prefix" (plan C4 step 2). Not exact; a wrong guess here only means
// a marker gets set that silently does nothing, never a correctness issue.
const MIN_CACHEABLE_CHARS = 4096 * 4;

// Anthropic Batches API limits (claude-api skill's batches.md). A deliberately rough,
// conservative estimate — not an exact byte count of the real request JSON — this is a
// guard against an obviously-oversized run, not a promise of the exact boundary.
const MAX_BATCH_REQUESTS = 100_000;
const MAX_BATCH_BYTES = 256 * 1024 * 1024;
const BATCH_BYTES_SAFETY_MARGIN = 0.9;

// Read a school's roster in pages rather than one unbounded request — if a PostgREST
// db-max-rows cap is ever configured on the project (a common hardening default), an
// unpaginated read would silently truncate a large school's roster with no error.
const PAGE_SIZE = 1000;

interface AiBatchRunRow {
  id: string;
  batch_id: string | null;
  school_id: string;
  task: AiTask;
  prompt_id: string;
  prompt_version: number | null;
  status: 'pending' | 'submitting' | 'submitted' | 'processing' | 'ended' | 'ingested' | 'failed';
}

// ---------------------------------------------------------------------------------
// scheduleBatchRun — authenticated. The one INSERT into ai_batch_runs that RLS
// actually checks (plan C4 step 1).
// ---------------------------------------------------------------------------------

export async function scheduleBatchRun(
  task: AiTask,
  ctx: ScheduleBatchContext,
): Promise<{ runId: string }> {
  // Resolved with the staff member's OWN session, same as the synchronous path's
  // prompt lookup — RLS (is_school_member) scopes this to what the actor can read.
  const prompt = await resolvePrompt(ctx.supabase, task, ctx.schoolId);

  const { data: userData, error: userError } = await ctx.supabase.auth.getUser();
  if (userError || !userData?.user) {
    throw new AiGatewayError('scheduleBatchRun: no authenticated user on ctx.supabase', { cause: userError });
  }

  const { data, error } = await ctx.supabase
    .from('ai_batch_runs')
    .insert({
      school_id: ctx.schoolId,
      task,
      prompt_id: prompt.id,
      prompt_version: prompt.version,
      requested_by: userData.user.id,
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === RLS_REJECTION_CODE) {
      // The WITH CHECK (is_school_staff(school_id)) rejection — the one moment this
      // whole path checks a real identity (plan C4 step 1). Never retried.
      throw AiAuthzError.fromInsert('ai_batch_runs_insert', error.code, { cause: error });
    }
    throw new AiGatewayError('scheduleBatchRun: failed to create ai_batch_runs row', { cause: error });
  }

  return { runId: (data as { id: string }).id };
}

// ---------------------------------------------------------------------------------
// Shared helpers — service_role reads, always by primary key.
// ---------------------------------------------------------------------------------

async function fetchBatchRun(sb: SupabaseClient, runId: string): Promise<AiBatchRunRow> {
  const { data, error } = await sb
    .from('ai_batch_runs')
    .select('id, batch_id, school_id, task, prompt_id, prompt_version, status')
    .eq('id', runId)
    .maybeSingle<AiBatchRunRow>();
  if (error) {
    throw new AiGatewayError(`failed to read ai_batch_runs row '${runId}'`, { cause: error });
  }
  if (!data) {
    throw new AiGatewayError(`no ai_batch_runs row for runId '${runId}'`);
  }
  return data;
}

interface PromptFullRow {
  template: string;
  model_default: string | null;
  params: { max_words?: number; audience?: string } | null;
}

async function fetchPromptById(sb: SupabaseClient, promptId: string): Promise<PromptFullRow> {
  const { data, error } = await sb
    .from('prompts')
    .select('template, model_default, params')
    .eq('id', promptId)
    .maybeSingle<PromptFullRow>();
  if (error) {
    throw new AiGatewayError(`failed to read prompt '${promptId}'`, { cause: error });
  }
  if (!data) {
    throw new AiGatewayError(`prompt '${promptId}' not found`);
  }
  return data;
}

function buildSystemFooter(params: { max_words?: number; audience?: string }): string {
  const parts: string[] = [];
  if (params.audience) parts.push(`Audience: ${params.audience}.`);
  if (params.max_words) parts.push(`Keep the response under ${params.max_words} words.`);
  return parts.join(' ');
}

/**
 * Reads every row matching a filtered query, PAGE_SIZE at a time, via `.range()` —
 * never a single unbounded request. `fetchPage` should apply every filter and end with
 * `.range(rangeStart, rangeEnd)`.
 */
async function fetchAllPages<T>(
  // PromiseLike, not Promise: supabase-js query builders (e.g. the return type of
  // `sb.from(t).select(...).range(a, b)`) are thenable but not nominally `Promise`.
  fetchPage: (rangeStart: number, rangeEnd: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  context: string,
): Promise<T[]> {
  const rows: T[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await fetchPage(offset, offset + PAGE_SIZE - 1);
    if (error) {
      throw new AiGatewayError(`submitBatch: failed to read ${context}`, { cause: error });
    }
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

/** classId → subject, for every non-deleted class at a school with a non-null subject. */
async function fetchSubjectByClassId(sb: SupabaseClient, schoolId: string): Promise<Map<string, string>> {
  const classes = await fetchAllPages<{ id: string; subject: string | null }>(
    (start, end) =>
      sb
        .from('classes')
        .select('id, subject')
        .eq('school_id', schoolId)
        .is('deleted_at', null)
        .range(start, end),
    'classes',
  );
  const map = new Map<string, string>();
  for (const c of classes) {
    if (c.subject) map.set(c.id, c.subject);
  }
  return map;
}

/** One (student, class) pair to fan out over — see this file's header for scope. */
interface FanOutItem {
  studentId: string;
  studentName: string;
  classId: string;
  subject: string;
}

/**
 * Derives the (student, class) fan-out for a school via plain, safely-parameterized,
 * PAGINATED queries joined in application code — deliberately NOT a single
 * embedded-resource PostgREST query (`.select('...,classes!inner(subject)')`). That
 * syntax is real, but its exact filtering semantics are easy to get subtly wrong, and
 * unlike every other query in this module it cannot be proven against a live Postgres
 * instance in this environment (no Docker here — same constraint noted on the
 * migration steps). Obviously-correct queries plus an in-memory join is the boring,
 * verifiable choice.
 */
async function fetchFanOut(sb: SupabaseClient, schoolId: string): Promise<FanOutItem[]> {
  const students = await fetchAllPages<{ id: string; first_name: string; last_name: string }>(
    (start, end) =>
      sb
        .from('students')
        .select('id, first_name, last_name')
        .eq('school_id', schoolId)
        .eq('enrollment_status', 'enrolled')
        .is('deleted_at', null)
        .range(start, end),
    'students',
  );

  const enrolments = await fetchAllPages<{ student_id: string; class_id: string }>(
    (start, end) =>
      sb
        .from('enrolments')
        .select('student_id, class_id')
        .eq('school_id', schoolId)
        .is('end_date', null)
        .is('deleted_at', null)
        .range(start, end),
    'enrolments',
  );

  const subjectByClassId = await fetchSubjectByClassId(sb, schoolId);

  const nameByStudentId = new Map<string, string>();
  for (const s of students) {
    nameByStudentId.set(s.id, `${s.first_name} ${s.last_name}`);
  }

  const items: FanOutItem[] = [];
  for (const e of enrolments) {
    const studentName = nameByStudentId.get(e.student_id);
    const subject = subjectByClassId.get(e.class_id);
    if (studentName && subject) {
      items.push({ studentId: e.student_id, studentName, classId: e.class_id, subject });
    }
  }
  return items;
}

/**
 * Encodes ONLY {runId}:{studentId}:{classId} — never schoolId (plan C4 step 2: "a
 * string the app constructs is forgeable in a way a primary-key lookup isn't").
 * classId, not subject: a student legitimately enrolled in two classes that share a
 * subject string (two "English" sets, two "Science" classes) would otherwise produce
 * two fan-out items with an IDENTICAL custom_id — Anthropic's Batches API requires
 * custom_id to be unique per request and rejects the whole batch on a collision. All
 * three segments are fixed-format UUIDs (36 chars, no colons), so splitting into
 * exactly 3 parts is unambiguous.
 */
function encodeCustomId(runId: string, studentId: string, classId: string): string {
  return `${runId}:${studentId}:${classId}`;
}

function decodeCustomId(customId: string): { runId: string; studentId: string; classId: string } {
  const parts = customId.split(':');
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
    throw new AiGatewayError(`malformed batch custom_id: '${customId}'`);
  }
  const [runId, studentId, classId] = parts as [string, string, string];
  return { runId, studentId, classId };
}

/**
 * Deterministic idempotency key derived from a batch item's custom_id — NOT a fresh
 * randomUUID() per call. This is what makes ingestBatch retry-safe: if it's invoked
 * twice for the same batch (an overlapping cron tick, a retry after a mid-run crash),
 * the SAME custom_id always produces the SAME request_id, so store.ts's
 * insertGeneration dedups it via the existing unique-violation-then-fetch path — the
 * same mechanism the synchronous path uses, just fed a reproducible key instead of a
 * fresh one (see 20260721100000_ai_log_idempotency_keys.sql). This is a private,
 * in-process hashing convention — NOT a claim of RFC 4122 UUIDv5 namespace-hash
 * compliance — it only needs to be stable and shaped like a uuid column expects.
 */
function deterministicRequestId(customId: string): string {
  const hash = createHash('sha256').update(customId).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Refuses loudly, before spending anything, if a run would exceed Anthropic's stated
 * Batches API limits (100,000 requests / 256 MB). Splitting one run across multiple
 * Anthropic batches needs a schema change (ai_batch_runs holds exactly one batch_id
 * today) — real, deferred, out of scope for this step (see this file's header). This
 * guard exists so that gap fails as a clear, named error instead of a confusing 400
 * from Anthropic on the one night a large school's run actually matters.
 */
function assertBatchWithinProviderLimits(items: BatchRequestItem[]): void {
  if (items.length > MAX_BATCH_REQUESTS) {
    throw new AiGatewayError(
      `submitBatch: ${items.length} requests exceeds Anthropic's ${MAX_BATCH_REQUESTS}-request batch ` +
        'limit — this run needs chunking across multiple Anthropic batches, not yet implemented (see plan Part E)',
    );
  }
  const estimatedBytes = items.reduce((sum, item) => sum + item.system.length + item.user.length, 0);
  if (estimatedBytes > MAX_BATCH_BYTES * BATCH_BYTES_SAFETY_MARGIN) {
    throw new AiGatewayError(
      `submitBatch: estimated payload (~${Math.round(estimatedBytes / (1024 * 1024))} MB across ` +
        `${items.length} requests) is too close to Anthropic's 256 MB batch limit — this run needs ` +
        'chunking across multiple Anthropic batches, not yet implemented (see plan Part E)',
    );
  }
}

// ---------------------------------------------------------------------------------
// submitBatch — service_role. Reads ai_batch_runs by primary key; never takes
// schoolId as a parameter (plan C4 step 2).
// ---------------------------------------------------------------------------------

async function recordSubmittedBatchId(sb: SupabaseClient, runId: string, batchId: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await sb
      .from('ai_batch_runs')
      .update({ batch_id: batchId, status: 'submitted', updated_at: new Date().toISOString() })
      .eq('id', runId);
    if (!error) return;
    lastError = error;
  }
  // Anthropic's Batches API has no client-supplied idempotency key (unlike the
  // insert-based writes this module otherwise relies on) — there is no way to make
  // the CREATE itself retry-safe. The one thing possible is failing LOUDLY, distinctly
  // from every other error in this module, so an operator never blindly retries
  // submitBatch and silently double-submits a real, billed batch.
  throw new AiGatewayError(
    `submitBatch: batch '${batchId}' was created at Anthropic but recording it on ` +
      `ai_batch_runs '${runId}' failed after retry. DO NOT call submitBatch again for ` +
      `this run — it would create a SECOND real batch. Reconcile manually: set ` +
      `batch_id='${batchId}', status='submitted' on that row by hand.`,
    { cause: lastError },
  );
}

export async function submitBatch(
  runId: string,
  sb: SupabaseClient,
  provider: Provider,
): Promise<{ batchId: string }> {
  const run = await fetchBatchRun(sb, runId);

  if (run.batch_id) {
    // Idempotent: already submitted (or further along). A second submission would
    // double-charge Anthropic for the same run.
    return { batchId: run.batch_id };
  }
  if (run.status === 'submitting') {
    // The claim below is taken as late as possible — immediately before the
    // Anthropic call — precisely so this state is ONLY ever reached by a concurrent
    // submission genuinely in flight, or a crash in that narrow window (between the
    // claim and provider.submitBatch/recordSubmittedBatchId). Every OTHER failure
    // mode in this function (unresolvable prompt, empty roster, an oversized run)
    // throws BEFORE the claim, leaving the row untouched at 'pending' — see the
    // comment above the claim for why that ordering matters. Those two remaining
    // cases (still in flight vs. crashed mid-claim) cannot be safely told apart
    // automatically — auto-resuming risks the exact double-submit this state exists
    // to prevent.
    throw new AiGatewayError(
      `submitBatch: ai_batch_runs '${runId}' is already 'submitting' with no batch_id recorded. ` +
        'This means either a concurrent submission is in flight, or a previous attempt crashed ' +
        "after claiming it but before Anthropic returned. An operator must confirm no other " +
        "submission is running, then manually reset status to 'pending' before retrying.",
    );
  }
  if (run.status !== 'pending') {
    throw new AiGatewayError(
      `submitBatch: ai_batch_runs '${runId}' has status '${run.status}' but no batch_id — inconsistent state`,
    );
  }

  // Deliberately NOT claimed yet. Everything below this point — resolving the prompt,
  // fanning out over the roster, rendering each item, the size guard — is expected to
  // throw under real, ordinary conditions (this module's own header names one that
  // WILL throw on the seeded report_card.comment prompt today). None of that risk
  // should strand the row at 'submitting': a caught-and-rethrown failure here has
  // proven, by construction, that Anthropic was never called, so the row is still
  // exactly as safe to retry as if nothing had happened. An earlier version of this
  // fix claimed the row before this work and left every one of these expected
  // failures needing manual DB surgery to recover from — found in review before this
  // shipped.
  const prompt = await fetchPromptById(sb, run.prompt_id);
  const model = resolveModel(prompt.model_default);
  const params = prompt.params ?? {};
  const system = buildSystemFooter(params);
  const cacheSystem = system.length >= MIN_CACHEABLE_CHARS;
  const maxTokens = Math.ceil((params.max_words ?? 200) * 2);

  const fanOut = await fetchFanOut(sb, run.school_id);
  if (fanOut.length === 0) {
    throw new AiGatewayError(`submitBatch: no (student, subject) pairs found for school '${run.school_id}'`);
  }

  // render() throws on the FIRST unfilled placeholder — for a template needing more
  // than {{student_name}}/{{subject}} (report_card.comment's own {{teacher_notes}},
  // for instance — see this file's header), every item needs the identical missing
  // field, so this fails loudly here, before any Anthropic spend, rather than
  // limping through with broken content.
  const items: BatchRequestItem[] = fanOut.map((f) => ({
    customId: encodeCustomId(runId, f.studentId, f.classId),
    model,
    system,
    cacheSystem,
    user: render(prompt.template, { student_name: f.studentName, subject: f.subject }),
    maxTokens,
  }));

  assertBatchWithinProviderLimits(items);

  // Atomically claim the run NOW — immediately before the one genuinely non-
  // idempotent operation. Closes a real race: two overlapping submitBatch calls for
  // the same runId (an overlapping cron tick while this call is still in flight; two
  // workers) could otherwise both reach this point and both create a real, billed
  // Anthropic batch. Postgres's own row-level locking during this UPDATE — not
  // application logic — is what makes only one caller's claim succeed. The narrower
  // this window, the smaller the (still-present, still-named-above) risk of a crash
  // between the claim and provider.submitBatch leaving the row genuinely stuck.
  const { data: claimed, error: claimError } = await sb
    .from('ai_batch_runs')
    .update({ status: 'submitting', updated_at: new Date().toISOString() })
    .eq('id', runId)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();
  if (claimError) {
    throw new AiGatewayError(`submitBatch: failed to claim ai_batch_runs '${runId}' for submission`, {
      cause: claimError,
    });
  }
  if (!claimed) {
    throw new AiGatewayError(
      `submitBatch: ai_batch_runs '${runId}' was claimed by a concurrent submission before this one`,
    );
  }

  const { batchId } = await provider.submitBatch(items);
  await recordSubmittedBatchId(sb, runId, batchId);

  return { batchId };
}

// ---------------------------------------------------------------------------------
// ingestBatch — service_role. Same lookup-by-runId discipline (plan C4 step 3).
// ---------------------------------------------------------------------------------

async function ingestOneItem(
  sb: SupabaseClient,
  run: { school_id: string; prompt_id: string; prompt_version: number; task: AiTask },
  model: ApiModel,
  subjectByClassId: Map<string, string>,
  classId: string,
  studentId: string,
  item: BatchResultItem,
): Promise<'drafted' | 'skipped'> {
  // Defense-in-depth cross-check (plan C4 step 3): custom_id never carried schoolId in
  // the first place, but re-derive "does this student really belong to this run's
  // school" independently anyway, against the row read off ai_batch_runs by primary
  // key — never trusting a string.
  const { data: studentRow, error: studentError } = await sb
    .from('students')
    .select('id, school_id, first_name, last_name')
    .eq('id', studentId)
    .maybeSingle();
  const student = studentError
    ? null
    : (studentRow as { id: string; school_id: string; first_name: string; last_name: string } | null);
  const schoolMismatch = !student || student.school_id !== run.school_id;

  // The class may have been deleted (or its subject cleared) between submit and
  // ingest — re-resolved fresh at ingest time rather than trusting a value carried
  // over from submit, so this is the CURRENT state, not a stale one.
  const subject = subjectByClassId.get(classId);

  const succeeded = item.status === 'succeeded' && !schoolMismatch && subject !== undefined && item.output !== undefined;
  const usage = item.usage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
  const costUsd = Number(
    cost(
      {
        uncachedInputTokens: usage.inputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheCreationTokens: usage.cacheCreationTokens,
        outputTokens: usage.outputTokens,
      },
      model,
      true, // isBatch — the 50% discount (plan C4)
    ).toFixed(6),
  );
  const status: 'ok' | 'error' | 'timeout' = succeeded ? 'ok' : item.status === 'expired' ? 'timeout' : 'error';

  const generationId = await insertGeneration(sb, {
    request_id: deterministicRequestId(item.customId),
    school_id: run.school_id,
    prompt_id: run.prompt_id,
    prompt_version: run.prompt_version,
    task: run.task,
    model,
    input: { student_name: student ? `${student.first_name} ${student.last_name}` : '', subject: subject ?? '' },
    output: succeeded ? { text: item.output as string } : null,
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    cost_usd: costUsd,
    // The Batches API doesn't expose per-item request/response timing.
    latency_ms: 0,
    status,
  });

  if (!succeeded) {
    return 'skipped'; // errored/expired/mismatched/stale-class — no ai_content row (plan C4 step 3 / C6)
  }

  await insertContent(
    sb,
    {
      school_id: run.school_id,
      content_type: run.task,
      subject_student_id: studentId,
      class_id: classId,
      body: { text: item.output as string },
      status: 'draft',
      authored_by: 'ai',
      ai_generation_id: generationId,
      prompt_id: run.prompt_id,
      model,
    },
    generationId,
  );

  return 'drafted';
}

export async function ingestBatch(
  runId: string,
  sb: SupabaseClient,
  provider: Provider,
): Promise<{ generations: number; drafts: number }> {
  const run = await fetchBatchRun(sb, runId);

  if (run.status === 'ingested') {
    // Idempotent: already fully processed. A cron loop calling this again after
    // success is a no-op, not an error.
    return { generations: 0, drafts: 0 };
  }
  if (!run.batch_id) {
    throw new AiGatewayError(`ingestBatch: ai_batch_runs '${runId}' has no batch_id — call submitBatch first`);
  }
  if (run.prompt_version == null) {
    throw new AiGatewayError(`ingestBatch: ai_batch_runs '${runId}' has no prompt_version recorded`);
  }

  const status = await provider.batchStatus(run.batch_id);
  if (status.processingStatus !== 'ended') {
    // Not ready yet — the expected, common case while a cron loop polls. Not an
    // error: C1's return type has no "not ready" variant, so a silent no-op this
    // cycle is the correct signal.
    return { generations: 0, drafts: 0 };
  }

  const prompt = await fetchPromptById(sb, run.prompt_id);
  const model = resolveModel(prompt.model_default);
  const subjectByClassId = await fetchSubjectByClassId(sb, run.school_id);
  const runForItems = {
    school_id: run.school_id,
    prompt_id: run.prompt_id,
    prompt_version: run.prompt_version,
    task: run.task,
  };

  let generations = 0;
  let drafts = 0;
  for await (const item of provider.batchResults(run.batch_id)) {
    const decoded = decodeCustomId(item.customId);
    if (decoded.runId !== runId) {
      // Belongs to a different run — shouldn't happen (batch_id is unique to this
      // run), but never trust a string blindly.
      continue;
    }
    try {
      const outcome = await ingestOneItem(
        sb,
        runForItems,
        model,
        subjectByClassId,
        decoded.classId,
        decoded.studentId,
        item,
      );
      generations += 1;
      if (outcome === 'drafted') drafts += 1;
    } catch (itemError) {
      // A per-item WRITE failure (as opposed to an expected provider-side
      // error/expiry, which ingestOneItem already handles without throwing) must
      // never abort the whole run — plan C4's "a single bad item never aborts the
      // run" promise covers this case too, not just provider-side errors. Not
      // counted in generations/drafts; if a log row was written before the failure,
      // it still exists and can be reconciled separately.
      console.error(`ingestBatch: item '${item.customId}' failed unexpectedly`, itemError);
    }
  }

  const { error: updateError } = await sb
    .from('ai_batch_runs')
    .update({ status: 'ingested', ingested_at: new Date().toISOString() })
    .eq('id', runId);
  if (updateError) {
    // Unlike submitBatch's analogous failure, retrying ingestBatch here is SAFE: every
    // per-item write above is idempotent via deterministicRequestId, so re-running the
    // whole loop just re-fetches already-committed rows instead of duplicating them.
    throw new AiGatewayError(
      `ingestBatch: processed all items for '${runId}' but failed to mark it ingested — ` +
        `safe to retry ingestBatch (idempotent per-item writes), unlike submitBatch's ` +
        `equivalent failure`,
      { cause: updateError },
    );
  }

  return { generations, drafts };
}
