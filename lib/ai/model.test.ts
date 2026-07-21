import { describe, expect, it } from 'vitest';
import { cost, PRICES, resolveModel } from './model.js';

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
    expect(() => resolveModel('gpt-4')).toThrow(/unrecognized model/);
    expect(() => resolveModel('claude-sonnet-4-6')).toThrow(/unrecognized model/);
  });
});

describe('cost', () => {
  // Plan C4's "1,400 report cards" gate arithmetic: shared prefix 4,500 tok,
  // per-student unique input 300 tok, output 200 tok, Haiku rates $1/$5 per MTok.
  const PINNED_NOW = new Date('2026-07-21T00:00:00Z');

  it('reproduces the $8.12 baseline (synchronous, no cache, full price) over 1,400 calls', () => {
    const perCall = cost(
      { uncachedInputTokens: 4800, cacheReadTokens: 0, cacheCreationTokens: 0, outputTokens: 200 },
      'claude-haiku-4-5',
      false,
      PINNED_NOW,
    );
    expect(perCall).toBeCloseTo(0.0058, 4);
    expect(perCall * 1400).toBeCloseTo(8.12, 1);
  });

  it('reproduces the $4.06 batch-only figure (50% off, the dependable number)', () => {
    const perCall = cost(
      { uncachedInputTokens: 4800, cacheReadTokens: 0, cacheCreationTokens: 0, outputTokens: 200 },
      'claude-haiku-4-5',
      true,
      PINNED_NOW,
    );
    expect(perCall).toBeCloseTo(0.0029, 4);
    expect(perCall * 1400).toBeCloseTo(4.06, 1);
  });

  it('reproduces the ~$1.23 ideal batch+caching figure (one write, 1,399 reads)', () => {
    const writeCall = cost(
      { uncachedInputTokens: 300, cacheReadTokens: 0, cacheCreationTokens: 4500, outputTokens: 200 },
      'claude-haiku-4-5',
      true,
      PINNED_NOW,
    );
    const readCall = cost(
      { uncachedInputTokens: 300, cacheReadTokens: 4500, cacheCreationTokens: 0, outputTokens: 200 },
      'claude-haiku-4-5',
      true,
      PINNED_NOW,
    );
    const total = writeCall + readCall * 1399;
    expect(total).toBeCloseTo(1.23, 1);
  });

  it('does NOT add cache tokens back into the uncached figure (no double-counting)', () => {
    const withCache = cost(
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
    const beforeCutoff = cost(usage, 'claude-sonnet-5', false, new Date('2026-08-01T00:00:00Z'));
    const afterCutoff = cost(usage, 'claude-sonnet-5', false, new Date('2026-09-01T00:00:00Z'));
    expect(beforeCutoff).toBeCloseTo(2, 6); // intro $2/MTok
    expect(afterCutoff).toBeCloseTo(3, 6); // standard $3/MTok
  });
});
