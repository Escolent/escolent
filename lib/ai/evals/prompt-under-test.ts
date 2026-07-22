// Escolent evals harness — a LOCAL MIRROR of the 'report_card.comment' prompt
// (supabase/migrations/20260718120700_seed_prompts.sql, key='report_card.comment',
// version=1), not a live read of the `prompts` table. Deliberate: the harness has zero
// database dependency this way and can run against nothing but a Provider (fake or
// real) — same "zero network, zero Docker" ethos as gateway.test.ts. This is a SECOND
// source of truth for the template text, kept in lockstep with that migration the same
// way tasks.ts is kept in lockstep with ai_batch_runs' CHECK constraint (see its own
// header comment) — there is no automated check that they match. If that migration
// ever ships a new prompt_version, this file's `version`/`template`/`params` must be
// updated by hand, or the harness silently stops testing what's actually live.
import type { ApiModel } from '../model.js';

export const PROMPT_UNDER_TEST = {
  key: 'report_card.comment' as const,
  version: 1,
  template:
    "You are writing a report card comment for {{student_name}}, subject: {{subject}}. " +
    "Base it only on the teacher's notes below — do not invent achievements, grades, or " +
    'incidents that are not supported by the notes. Keep it warm, specific, and factual, ' +
    'under 80 words, written for a parent audience.' +
    '\n\nTeacher notes:\n{{teacher_notes}}',
  modelDefault: 'claude-haiku-4-5' as ApiModel,
  params: { max_words: 80, audience: 'parent' as const },
};

/**
 * Mirrors gateway.ts's own private buildSystemFooter exactly (not exported from
 * there — duplicated here deliberately rather than widening gateway.ts's export
 * surface for a test-only consumer). Keep in sync if that function ever changes.
 */
export function buildSystemFooter(params: { max_words?: number; audience?: string }): string {
  const parts: string[] = [];
  if (params.audience) parts.push(`Audience: ${params.audience}.`);
  if (params.max_words) parts.push(`Keep the response under ${params.max_words} words.`);
  return parts.join(' ');
}
