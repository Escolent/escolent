// Mirrors prompts.key (supabase/migrations/20260718120700_seed_prompts.sql,
// 20260727140000_attendance.sql) AND the CHECK on ai_batch_runs.task
// (20260721090000_create_ai_batch_runs.sql) — but ONLY for tasks that are
// actually batchable. Adding a BATCHABLE task is one edit here plus one edit
// in that migration's CHECK, kept deliberately in lockstep rather than left
// to drift. 'attendance.assistant' (added 2026-07-27) is deliberately NOT in
// that CHECK: it is a synchronous, per-query request/response call (the
// "Ask Escolent" assistant) with no batch/overnight use case — there is
// nothing to schedule ahead of time the way an overnight report-card run is.
export type AiTask = 'report_card.comment' | 'parent_message.draft' | 'attendance.assistant';

export const AI_TASKS: readonly AiTask[] = [
  'report_card.comment',
  'parent_message.draft',
  'attendance.assistant',
] as const;

export function isAiTask(x: string): x is AiTask {
  return (AI_TASKS as readonly string[]).includes(x);
}
