// Escolent evals harness — the runner. Provider-agnostic by construction: takes a
// `generate` and a `judge` completion provider as plain dependencies (see
// CompletionProvider in judge.ts), never imports '@anthropic-ai/sdk' or any other
// vendor SDK directly — consistent with ADR-002 / CLAUDE.md non-negotiable #3. In
// tests (run.test.ts) both are hand-stubbed fakes, zero network, zero spend, the
// same pattern as gateway.test.ts. In production (cli.ts) both happen to be the same
// createAnthropicProvider() instance, called with different `model` values — but
// nothing in this file assumes that; a different vendor for the judge than the
// generator would work unchanged.
import { render } from '../render.js';
import { runDeterministicChecks, type DeterministicResult } from './checks/deterministic.js';
import { JUDGE_MODEL, judgePassed, scoreWithJudge, type CompletionProvider, type JudgeScore } from './judge.js';
import { buildSystemFooter, PROMPT_UNDER_TEST } from './prompt-under-test.js';
import type { EvalExample } from './types.js';

export interface ExampleResult {
  id: string;
  school: string;
  synthetic: boolean;
  output: string | null;
  deterministic: DeterministicResult;
  judge: { score: JudgeScore | null; raw: string } | null;
  passed: boolean;
  error?: string;
}

export interface EvalRunResult {
  promptKey: string;
  promptVersion: number;
  judgeModel: string;
  ranJudge: boolean;
  total: number;
  passed: number;
  passRate: number;
  threshold: number;
  overallPass: boolean;
  examples: ExampleResult[];
}

export interface RunEvalsOptions {
  /** Default true. Set false to score on Tier 1 (deterministic) checks alone — zero
   * API spend for the judge call, useful for a quick, free sanity pass. */
  runJudge?: boolean;
  /** Fraction of examples that must pass for the overall run to pass. Locked
   * 2026-07-25 at 0.85, replacing the 0.8 placeholder — calibrated against three
   * real, stable runs of prompt v4 with the corrected (relative-specificity,
   * split-criterion) rubric: 20/21 (95.2%), 21/21 (100%), 20/21 (95.2%). Both
   * sub-100% runs failed the same example (ashcombe-004), a genuine near-miss on
   * warmth/tone, not judge noise bouncing across different examples — see
   * lib/ai/evals/results/README.md for the full calibration record. */
  threshold?: number;
}

const DEFAULT_THRESHOLD = 0.85;

export async function runEvals(
  examples: EvalExample[],
  deps: { generate: CompletionProvider; judge: CompletionProvider },
  opts: RunEvalsOptions = {},
): Promise<EvalRunResult> {
  const runJudge = opts.runJudge ?? true;
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;

  const results: ExampleResult[] = [];

  for (const example of examples) {
    let output: string | null = null;
    let deterministic: DeterministicResult = { passed: false, failures: ['generation failed'] };
    let judge: { score: JudgeScore | null; raw: string } | null = null;
    let error: string | undefined;

    try {
      const user = render(PROMPT_UNDER_TEST.template, example.input);
      const system = buildSystemFooter(PROMPT_UNDER_TEST.params);
      // Same heuristic as gateway.ts (~2 tokens/word, not load-bearing).
      const maxTokens = Math.ceil(example.max_words * 2);

      const completion = await deps.generate.complete({
        model: PROMPT_UNDER_TEST.modelDefault,
        system,
        user,
        maxTokens,
      });
      output = completion.output;
      deterministic = runDeterministicChecks(output, example);

      if (runJudge && deterministic.passed) {
        judge = await scoreWithJudge(example, output, deps.judge);
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    const judgeOk = !runJudge || (judge?.score != null && judgePassed(judge.score));
    const passed = deterministic.passed && judgeOk && error === undefined;

    results.push({
      id: example.id,
      school: example.school,
      synthetic: example.synthetic ?? false,
      output,
      deterministic,
      judge,
      passed,
      error,
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const passRate = examples.length === 0 ? 0 : passedCount / examples.length;

  return {
    promptKey: PROMPT_UNDER_TEST.key,
    promptVersion: PROMPT_UNDER_TEST.version,
    judgeModel: JUDGE_MODEL,
    ranJudge: runJudge,
    total: examples.length,
    passed: passedCount,
    passRate,
    threshold,
    overallPass: passRate >= threshold,
    examples: results,
  };
}
