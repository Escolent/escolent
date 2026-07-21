// Mirrors prompts.key (supabase/migrations/20260718120700_seed_prompts.sql) AND the
// CHECK on ai_batch_runs.task (20260721090000_create_ai_batch_runs.sql). Adding a task
// is one edit here plus one edit in that migration's CHECK, kept deliberately in
// lockstep rather than left to drift.
export type AiTask = 'report_card.comment' | 'parent_message.draft';

export const AI_TASKS: readonly AiTask[] = ['report_card.comment', 'parent_message.draft'] as const;

export function isAiTask(x: string): x is AiTask {
  return (AI_TASKS as readonly string[]).includes(x);
}
