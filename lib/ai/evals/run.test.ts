// Tests run.ts's own logic with hand-stubbed generate/judge providers — zero network,
// zero API spend, same pattern as ../gateway.test.ts. This is what "provably correct
// before we ever spend a real token on it" means concretely: every branch below (a
// clean pass, a Tier 1 rejection, a Tier 2 rejection, an unparseable judge response, a
// generation error, judge-skipped mode, and the pass-rate/threshold arithmetic) is
// exercised without cli.ts or createAnthropicProvider() ever being touched.
import { describe, expect, it } from 'vitest';
import type { CompleteParams, CompleteResult, Provider } from '../provider.js';
import { runEvals } from './run.js';
import type { EvalExample } from './types.js';

const USAGE_STUB = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 };

function makeExample(overrides: Partial<EvalExample> = {}): EvalExample {
  return {
    id: 'ex-1',
    school: 'Ashcombe Grange School',
    input: {
      student_name: 'Alice Ndlovu',
      subject: 'Mathematics',
      teacher_notes: 'Great group work this term.',
      // v5 (20260808010000_report_card_prompt_v5_academic_context.sql)
      // requires this placeholder be filled — render.ts throws on any
      // unfilled {{...}}, see PROMPT_UNDER_TEST's own header comment.
      academic_context: 'No graded work recorded yet this term. No attendance data recorded yet this term.',
    },
    must_mention: ['group work'],
    max_words: 80,
    ...overrides,
  };
}

/** Mirrors gateway.test.ts's createStubProvider — a Provider whose complete() is
 * scripted by the caller, with the other three (batch-only) methods throwing since
 * the eval harness never calls them. */
function stubProvider(complete: (p: CompleteParams) => CompleteResult): { provider: Provider; calls: CompleteParams[] } {
  const calls: CompleteParams[] = [];
  return {
    calls,
    provider: {
      async complete(p: CompleteParams): Promise<CompleteResult> {
        calls.push(p);
        return complete(p);
      },
      async submitBatch(): Promise<never> {
        throw new Error('not used in the eval harness');
      },
      async batchStatus(): Promise<never> {
        throw new Error('not used in the eval harness');
      },
      // eslint-disable-next-line require-yield -- deliberately throws before yielding
      async *batchResults(): AsyncIterable<never> {
        throw new Error('not used in the eval harness');
      },
    },
  };
}

const GOOD_OUTPUT = 'Alice has shown great group work this term and is a pleasure to teach.';
const ALL_FIVES = JSON.stringify({ groundedness: 5, warmth: 5, specificity: 5, tone: 5, rationale: 'Solid.' });

describe('runEvals', () => {
  it('passes an example whose output clears deterministic checks and the judge scores every axis >= 4', async () => {
    const { provider: generate } = stubProvider(() => ({ output: GOOD_OUTPUT, usage: USAGE_STUB, stopReason: 'end_turn' }));
    const { provider: judge, calls: judgeCalls } = stubProvider(() => ({ output: ALL_FIVES, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample()], { generate, judge });

    expect(result.overallPass).toBe(true);
    expect(result.examples[0].passed).toBe(true);
    // Judge always runs Sonnet, independent of whatever model the generator used.
    expect(judgeCalls[0].model).toBe('claude-sonnet-5');
  });

  it('renders the real report_card.comment template into the generate call', async () => {
    const { provider: generate, calls } = stubProvider(() => ({ output: GOOD_OUTPUT, usage: USAGE_STUB, stopReason: 'end_turn' }));
    const { provider: judge } = stubProvider(() => ({ output: ALL_FIVES, usage: USAGE_STUB, stopReason: 'end_turn' }));

    await runEvals([makeExample()], { generate, judge });

    expect(calls[0].model).toBe('claude-haiku-4-5');
    expect(calls[0].user).toContain('Alice Ndlovu');
    expect(calls[0].user).toContain('Great group work this term.');
    expect(calls[0].system).toContain('Keep the response under 80 words');
  });

  it('fails deterministic checks and never calls the judge when the output fabricates a number', async () => {
    const { provider: generate } = stubProvider(() => ({
      output: 'Alice scored 97% on every test this term.',
      usage: USAGE_STUB,
      stopReason: 'end_turn',
    }));
    const { provider: judge, calls: judgeCalls } = stubProvider(() => ({ output: ALL_FIVES, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample()], { generate, judge });

    expect(result.examples[0].deterministic.passed).toBe(false);
    expect(result.examples[0].deterministic.failures.some((f) => f.includes('fabrication'))).toBe(true);
    expect(result.examples[0].passed).toBe(false);
    expect(judgeCalls).toHaveLength(0); // no spend on an example that already failed Tier 1
  });

  it('fails deterministic checks when the output exceeds max_words', async () => {
    const longOutput = new Array(90).fill('word').join(' ');
    const { provider: generate } = stubProvider(() => ({ output: longOutput, usage: USAGE_STUB, stopReason: 'end_turn' }));
    const { provider: judge, calls: judgeCalls } = stubProvider(() => ({ output: ALL_FIVES, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample({ max_words: 80 })], { generate, judge });

    expect(result.examples[0].deterministic.failures.some((f) => f.includes('word count'))).toBe(true);
    expect(judgeCalls).toHaveLength(0);
  });

  it('fails when the judge scores any axis below 4, even though deterministic checks pass', async () => {
    const { provider: generate } = stubProvider(() => ({ output: GOOD_OUTPUT, usage: USAGE_STUB, stopReason: 'end_turn' }));
    const lowWarmth = JSON.stringify({ groundedness: 5, warmth: 2, specificity: 5, tone: 5, rationale: 'Generic.' });
    const { provider: judge } = stubProvider(() => ({ output: lowWarmth, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample()], { generate, judge });

    expect(result.examples[0].deterministic.passed).toBe(true);
    expect(result.examples[0].judge?.score?.warmth).toBe(2);
    expect(result.examples[0].passed).toBe(false);
  });

  it('treats an unparseable judge response as a failure, never a silent pass', async () => {
    const { provider: generate } = stubProvider(() => ({ output: GOOD_OUTPUT, usage: USAGE_STUB, stopReason: 'end_turn' }));
    const { provider: judge } = stubProvider(() => ({ output: 'not json at all', usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample()], { generate, judge });

    expect(result.examples[0].judge?.score).toBeNull();
    expect(result.examples[0].passed).toBe(false);
  });

  it('surfaces a generation error as a failed example rather than throwing the whole run', async () => {
    const generate: Provider = {
      async complete(): Promise<CompleteResult> {
        throw new Error('rate limited');
      },
      async submitBatch(): Promise<never> {
        throw new Error('not used in the eval harness');
      },
      async batchStatus(): Promise<never> {
        throw new Error('not used in the eval harness');
      },
      // eslint-disable-next-line require-yield -- deliberately throws before yielding
      async *batchResults(): AsyncIterable<never> {
        throw new Error('not used in the eval harness');
      },
    };
    const { provider: judge, calls: judgeCalls } = stubProvider(() => ({ output: ALL_FIVES, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample()], { generate, judge });

    expect(result.examples[0].error).toContain('rate limited');
    expect(result.examples[0].passed).toBe(false);
    expect(judgeCalls).toHaveLength(0);
  });

  it('skips the judge entirely when runJudge is false, scoring on deterministic checks alone', async () => {
    const { provider: generate } = stubProvider(() => ({ output: GOOD_OUTPUT, usage: USAGE_STUB, stopReason: 'end_turn' }));
    const { provider: judge, calls: judgeCalls } = stubProvider(() => ({ output: ALL_FIVES, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample()], { generate, judge }, { runJudge: false });

    expect(judgeCalls).toHaveLength(0);
    expect(result.ranJudge).toBe(false);
    expect(result.examples[0].passed).toBe(true);
  });

  it('computes an overall pass rate against the given threshold across multiple examples', async () => {
    let call = 0;
    const { provider: generate } = stubProvider(() => {
      call += 1;
      return {
        output: call === 1 ? GOOD_OUTPUT : 'Bob scored 42 on the impossible exam.',
        usage: USAGE_STUB,
        stopReason: 'end_turn',
      };
    });
    const { provider: judge } = stubProvider(() => ({ output: ALL_FIVES, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals(
      [
        makeExample({ id: 'ex-1' }),
        makeExample({
          id: 'ex-2',
          input: {
            student_name: 'Bob Smith',
            subject: 'Science',
            teacher_notes: 'Bob worked hard.',
            academic_context: 'No graded work recorded yet this term. No attendance data recorded yet this term.',
          },
        }),
      ],
      { generate, judge },
    );

    // 1 of 2 passing = 50%, below the default 85% threshold.
    expect(result.passRate).toBe(0.5);
    expect(result.overallPass).toBe(false);
  });

  it('respects a custom threshold', async () => {
    const { provider: generate } = stubProvider(() => ({ output: GOOD_OUTPUT, usage: USAGE_STUB, stopReason: 'end_turn' }));
    const lowWarmth = JSON.stringify({ groundedness: 5, warmth: 1, specificity: 5, tone: 5, rationale: 'Generic.' });
    const { provider: judge } = stubProvider(() => ({ output: lowWarmth, usage: USAGE_STUB, stopReason: 'end_turn' }));

    const result = await runEvals([makeExample()], { generate, judge }, { threshold: 0 });

    expect(result.passRate).toBe(0); // the one example still fails the judge...
    expect(result.overallPass).toBe(true); // ...but a 0% threshold accepts it anyway
  });
});
