// Escolent evals harness — a LOCAL MIRROR of the 'report_card.comment' prompt
// (supabase/migrations/20260725130000_report_card_prompt_v3_specificity.sql,
// key='report_card.comment', version=3), not a live read of the `prompts` table.
// Deliberate: the harness has zero database dependency this way and can run against
// nothing but a Provider (fake or real) — same "zero network, zero Docker" ethos as
// gateway.test.ts. This is a SECOND source of truth for the template text, kept in
// lockstep with that migration the same way tasks.ts is kept in lockstep with
// ai_batch_runs' CHECK constraint (see its own header comment) — there is no automated
// check that they match. If that migration ever ships a new prompt_version, this
// file's `version`/`template`/`params` must be updated by hand, or the harness
// silently stops testing what's actually live.
//
// v1 -> v2 (2026-07-25): the first real eval run found failures concentrated on two
// judge axes — groundedness (the model added unrequested advice/explanations the
// notes never gave) and specificity (outputs generic enough to score 3/5 against the
// >=4 bar). v2 explicitly forbids inventing advice/explanations, not just
// achievements/grades/incidents, and requires anchoring to a concrete detail from the
// notes.
//
// v2 -> v3 (2026-07-25): after fixing two harness bugs (judge.ts wasn't shown
// subject/student_name, causing false "unsupported detail" dings; the deterministic
// name check couldn't tolerate a spelling variant), the corrected re-run showed
// groundedness was ALREADY essentially solved (20/21 >=4) — the causal/motivational-
// framing constraint originally planned next was retargeted, since the evidence
// didn't support it. The real remaining blocker was specificity (12/21 stuck at
// exactly 3/5): the model states the one fact the (usually short) notes give, then
// pads the rest of the ~80-word budget with generic evaluative filler. v3 explicitly
// names that pattern and permits a shorter comment over padding. See
// lib/ai/evals/results/README.md for both prior baselines this was measured against.
import type { ApiModel } from '../model.js';

export const PROMPT_UNDER_TEST = {
  key: 'report_card.comment' as const,
  version: 3,
  template:
    "You are writing a report card comment for {{student_name}}, subject: {{subject}}. " +
    "Use ONLY the teacher's notes below as your source of fact. Do not state, imply, " +
    'or recommend anything that is not directly present in the notes — no invented ' +
    'achievements, grades, or incidents; no suggestions, advice, or next steps the ' +
    'notes do not already give; no explanations, causes, or generic filler praise the ' +
    'notes do not support. Stay concrete throughout: every sentence must tie to ' +
    'something the notes actually say — do not pad with generic evaluative phrases ' +
    '(e.g. "a pleasure to have in class," "shows real strength," "positive difference ' +
    'in our classroom") that are not anchored to a specific detail. If the notes are ' +
    'brief, the comment should be brief too — do not stretch thin material to fill ' +
    'space. Keep it warm and factual, under 80 words, written for a parent audience.' +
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
