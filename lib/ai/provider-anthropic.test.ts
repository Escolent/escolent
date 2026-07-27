// Tests createAnthropicProvider's `thinking` gating logic with a hand-stubbed
// Anthropic client — zero network, zero API spend. What this file CANNOT prove (and
// does not claim to): that the real Anthropic API actually behaves the way the
// claude-api skill's model reference says it does for an omitted/disabled `thinking`
// field per model — that was confirmed against Anthropic's own documentation, not
// re-derived here. This only proves OUR code sends the right shape for each model.
import { describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { costFromRawUsage, createAnthropicProvider, PRICES, resolveModel } from './provider-anthropic.js';

// A minimal fake satisfying only the `client.messages.create` shape this provider
// actually calls — not a full mock of @anthropic-ai/sdk. Captures the last request
// so the test can assert on exactly what was sent, and returns a bare-minimum valid
// response shape (empty content is fine; extractText/usage mapping aren't what this
// file is testing).
function createFakeAnthropicClient() {
  let lastCreateParams: Record<string, unknown> | undefined;
  const client = {
    messages: {
      create: async (params: Record<string, unknown>) => {
        lastCreateParams = params;
        return {
          content: [],
          usage: { input_tokens: 1, output_tokens: 1 },
          stop_reason: 'end_turn',
        };
      },
    },
  } as unknown as Anthropic;
  return { client, getLastCreateParams: () => lastCreateParams };
}

describe('createAnthropicProvider — thinking gating (Sonnet-5 vs Haiku 4.5)', () => {
  it('omits `thinking` entirely for Haiku 4.5 — confirmed equivalent to no-thinking, no code change needed', async () => {
    const { client, getLastCreateParams } = createFakeAnthropicClient();
    const provider = createAnthropicProvider(client);

    await provider.complete({ model: 'claude-haiku-4-5', system: '', user: 'hi', maxTokens: 50 });

    const params = getLastCreateParams();
    expect(params).toBeDefined();
    expect('thinking' in (params as object) ? params!.thinking : undefined).toBeUndefined();
  });

  it('explicitly disables thinking for Sonnet 5 — closes the gap where omitting it would silently default to adaptive', async () => {
    const { client, getLastCreateParams } = createFakeAnthropicClient();
    const provider = createAnthropicProvider(client);

    await provider.complete({ model: 'claude-sonnet-5', system: '', user: 'hi', maxTokens: 50 });

    const params = getLastCreateParams();
    expect(params?.thinking).toEqual({ type: 'disabled' });
  });
});

// ---------------------------------------------------------------------------------
// Moved verbatim from the old model.test.ts (2026-07-27's provider-agnostic
// widening deleted model.ts — resolveModel/PRICES/costFromRawUsage now live here,
// same names and signatures, just renamed cost() -> costFromRawUsage() to reflect
// that it operates on the full Anthropic-specific raw usage split, not the generic
// cross-provider Usage shape gateway.ts/batch.ts see).
// ---------------------------------------------------------------------------------

describe('resolveModel', () => {
  it('normalizes the seeded placeholder to the current Haiku ID', () => {
    expect(resolveModel('claude-haiku')).toBe('claude-haiku-4-5');
  });

  it('treats null/undefined as the Haiku default', () => {
    expect(resolveModel(null)).toBe('claude-haiku-4-5');
    expect(resolveModel(undefined)).toBe('claude-haiku-4-5');
  });

  it('maps the short "haiku"/"sonnet" aliases', () => {
    expect(resolveModel('haiku')).toBe('claude-haiku-4-5');
    expect(resolveModel('sonnet')).toBe('claude-sonnet-5');
    expect(resolveModel('claude-sonnet')).toBe('claude-sonnet-5');
  });

  it('passes an already-valid current API ID through unchanged', () => {
    expect(resolveModel('claude-haiku-4-5')).toBe('claude-haiku-4-5');
    expect(resolveModel('claude-sonnet-5')).toBe('claude-sonnet-5');
  });

  it('fails closed on an unrecognized model rather than guessing', () => {
    expect(() => resolveModel('gpt-4')).toThrow(/unrecognized Anthropic model/);
    expect(() => resolveModel('claude-sonnet-4-6')).toThrow(/unrecognized Anthropic model/);
  });
});

describe('costFromRawUsage', () => {
  // Plan C4's "1,400 report cards" gate arithmetic: shared prefix 4,500 tok,
  // per-student unique input 300 tok, output 200 tok, Haiku rates $1/$5 per MTok.
  const PINNED_NOW = new Date('2026-07-21T00:00:00Z');

  it('reproduces the $8.12 baseline (synchronous, no cache, full price) over 1,400 calls', () => {
    const perCall = costFromRawUsage(
      { uncachedInputTokens: 4800, cacheReadTokens: 0, cacheCreationTokens: 0, outputTokens: 200 },
      'claude-haiku-4-5',
      false,
      PINNED_NOW,
    );
    expect(perCall).toBeCloseTo(0.0058, 4);
    expect(perCall * 1400).toBeCloseTo(8.12, 1);
  });

  it('reproduces the $4.06 batch-only figure (50% off, the dependable number)', () => {
    const perCall = costFromRawUsage(
      { uncachedInputTokens: 4800, cacheReadTokens: 0, cacheCreationTokens: 0, outputTokens: 200 },
      'claude-haiku-4-5',
      true,
      PINNED_NOW,
    );
    expect(perCall).toBeCloseTo(0.0029, 4);
    expect(perCall * 1400).toBeCloseTo(4.06, 1);
  });

  it('reproduces the ~$1.23 ideal batch+caching figure (one write, 1,399 reads)', () => {
    const writeCall = costFromRawUsage(
      { uncachedInputTokens: 300, cacheReadTokens: 0, cacheCreationTokens: 4500, outputTokens: 200 },
      'claude-haiku-4-5',
      true,
      PINNED_NOW,
    );
    const readCall = costFromRawUsage(
      { uncachedInputTokens: 300, cacheReadTokens: 4500, cacheCreationTokens: 0, outputTokens: 200 },
      'claude-haiku-4-5',
      true,
      PINNED_NOW,
    );
    const total = writeCall + readCall * 1399;
    expect(total).toBeCloseTo(1.23, 1);
  });

  it('does NOT add cache tokens back into the uncached figure (no double-counting)', () => {
    const withCache = costFromRawUsage(
      { uncachedInputTokens: 100, cacheReadTokens: 1000, cacheCreationTokens: 0, outputTokens: 0 },
      'claude-haiku-4-5',
      false,
      PINNED_NOW,
    );
    // 100 uncached @ full rate + 1000 read @ 10% rate, NOT 1100 @ full rate.
    const expected = 100 * PRICES['claude-haiku-4-5'].in + 1000 * PRICES['claude-haiku-4-5'].in * 0.1;
    expect(withCache).toBeCloseTo(expected, 10);
  });

  it('applies Sonnet 5 intro pricing before the cutoff, and standard pricing after', () => {
    const usage = { uncachedInputTokens: 1_000_000, cacheReadTokens: 0, cacheCreationTokens: 0, outputTokens: 0 };
    const beforeCutoff = costFromRawUsage(usage, 'claude-sonnet-5', false, new Date('2026-08-01T00:00:00Z'));
    const afterCutoff = costFromRawUsage(usage, 'claude-sonnet-5', false, new Date('2026-09-01T00:00:00Z'));
    expect(beforeCutoff).toBeCloseTo(2, 6); // intro $2/MTok
    expect(afterCutoff).toBeCloseTo(3, 6); // standard $3/MTok
  });
});
