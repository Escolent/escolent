// Escolent evals harness — Tier 2: LLM-as-judge rubric scoring. Only runs on examples
// that already cleared Tier 1 (checks/deterministic.ts) — no point spending on a
// rubric score for an output that already broke an explicit prompt instruction.
//
// Judge model is Sonnet, NOT Haiku, deliberately — the generator itself runs on
// Haiku (PROMPT_UNDER_TEST.modelDefault); grading Haiku's output with Haiku risks the
// judge sharing the generator's own blind spots and rating its mistakes as fine.
// Cost difference at this volume (dozens of short completions) is negligible either
// way, so this optimizes purely for judge quality — an Architect decision made
// specifically to avoid re-baselining pass thresholds later after an "upgrade."
//
// EXTENDED 2026-07-27: this stays Claude Sonnet PERMANENTLY, even after Gemini
// becomes the live product-facing generator — a deliberate exception, not a
// half-switch. The judge is an internal QA tool, never customer-facing; a fixed,
// independent judge is what makes cross-provider and cross-version quality
// comparisons meaningful over time (the whole point of a stable rubric). Real report
// generation for real schools goes fully to whichever provider is live; grading it
// does not follow.
import type { ApiModel } from '../provider-anthropic.js';
import type { Provider } from '../provider.js';
import type { EvalExample } from './types.js';

export const JUDGE_MODEL: ApiModel = 'claude-sonnet-5';

const AXES = ['groundedness', 'warmth', 'specificity', 'tone'] as const;

export interface JudgeScore {
  groundedness: number;
  warmth: number;
  specificity: number;
  tone: number;
  rationale: string;
}

/** The harness only ever needs `.complete()` — narrower than the full Provider
 * interface (submitBatch/batchStatus/batchResults are batch-path concerns this
 * harness has no use for), so a minimal fake in tests doesn't need to stub them. */
export type CompletionProvider = Pick<Provider, 'complete'>;

export function buildJudgePrompt(example: EvalExample, output: string): { system: string; user: string } {
  const system =
    'You are a strict, independent evaluator of AI-generated school report-card comments. ' +
    'You did not write the comment being graded — grade it on its own merits, and be willing ' +
    "to score low when it is warranted. The student's name and subject/class below are REAL, " +
    'given facts supplied to the writer — not something the writer invented. Do not score ' +
    'groundedness down for the comment naming the student or mentioning the given subject/ ' +
    "class; only score it down for content — claims, causes, or recommendations — that the " +
    "teacher's notes do not support. Respond with ONLY a single JSON object: no prose before " +
    'or after it, no markdown code fences.';

  const user =
    `Student: ${example.input.student_name} | Subject/class: ${example.input.subject}\n\n` +
    `Teacher's original notes:\n${example.input.teacher_notes}\n\n` +
    `Facts the comment should reflect, in its own words (not verbatim): ${example.must_mention.join('; ')}\n\n` +
    `Generated comment:\n${output}\n\n` +
    'Score the comment 1-5 on each axis (5 = best):\n' +
    '- groundedness: reflects ONLY what the notes say, and covers the listed facts (in the ' +
    "comment's own words — a paraphrase is fine, an omission or an invented detail is not)\n" +
    '- warmth: reads as caring about this specific child, not generic or robotic\n' +
    "- specificity: judge this RELATIVE TO how much concrete material the teacher's notes " +
    'actually contain, shown above — a comment that fully and precisely reflects a short, ' +
    'thin note should score just as well as one drawing on a longer note. Do NOT penalize ' +
    'the comment for the notes themselves being brief. Only score this low if the comment ' +
    'dilutes or vagues up a detail the notes DO provide (e.g. turning a specific fact into ' +
    'generic praise instead of stating it plainly), not because there was little material ' +
    'to begin with\n' +
    '- tone: appropriate for a parent reading it — no jargon, no clinical detachment\n\n' +
    'Respond with exactly this JSON shape, nothing else:\n' +
    '{"groundedness": <1-5>, "warmth": <1-5>, "specificity": <1-5>, "tone": <1-5>, "rationale": "<one sentence>"}';

  return { system, user };
}

/** Tolerates a model wrapping its JSON in prose or a code fence by slicing between
 * the first "{" and the last "}" before parsing — but a genuinely unparseable or
 * out-of-range response returns null rather than guessing a score. Callers must
 * treat null as a failure, never as a silent pass. */
export function parseJudgeResponse(raw: string): JudgeScore | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) return null;
  const p = parsed as Record<string, unknown>;

  for (const axis of AXES) {
    const v = p[axis];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || v > 5) return null;
  }
  if (typeof p.rationale !== 'string') return null;

  return {
    groundedness: p.groundedness as number,
    warmth: p.warmth as number,
    specificity: p.specificity as number,
    tone: p.tone as number,
    rationale: p.rationale,
  };
}

/**
 * Split pass criterion (revised 2026-07-25, after four prompt-iteration rounds showed
 * the previous "every axis >=4" bar was failing otherwise-strong comments over a
 * single soft dip, and conflating groundedness — the one failure mode that actually
 * matters, fabrication — with the three more subjective, correlated stylistic axes).
 *
 * - groundedness stays a strict individual gate, >=4, no exceptions: a fabricated or
 *   embellished claim about a real child is the one thing this harness cannot let
 *   through regardless of how warm or specific the rest of the comment reads.
 * - warmth/specificity/tone are graded together: their AVERAGE must be >=4 (so a
 *   comment has to be genuinely good on balance, not just clear one bar), with a
 *   FLOOR of >=3 on every individual one of the three (so one soft axis doesn't sink
 *   an otherwise-strong comment, but nothing can crater on a single axis unnoticed —
 *   e.g. warmth=2 with specificity=5 and tone=5 averages 4 but still fails the floor).
 */
export function judgePassed(score: JudgeScore): boolean {
  if (score.groundedness < 4) return false;

  const others = [score.warmth, score.specificity, score.tone];
  const average = others.reduce((sum, v) => sum + v, 0) / others.length;
  const floor = Math.min(...others);
  return average >= 4 && floor >= 3;
}

export async function scoreWithJudge(
  example: EvalExample,
  output: string,
  judge: CompletionProvider,
): Promise<{ score: JudgeScore | null; raw: string }> {
  const { system, user } = buildJudgePrompt(example, output);
  const result = await judge.complete({ model: JUDGE_MODEL, system, user, maxTokens: 300 });
  return { score: parseJudgeResponse(result.output), raw: result.output };
}
