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
import type { ApiModel } from '../model.js';
import type { Provider } from '../provider.js';
import type { EvalExample } from './types.js';

export const JUDGE_MODEL: ApiModel = 'claude-sonnet-5';

const AXES = ['groundedness', 'warmth', 'specificity', 'tone'] as const;
type Axis = (typeof AXES)[number];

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
    '- specificity: concrete and particular, not vague filler that could apply to anyone\n' +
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

export function judgePassed(score: JudgeScore): boolean {
  return (AXES as readonly Axis[]).every((axis) => score[axis] >= 4);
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
