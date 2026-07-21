// Escolent AI gateway — model resolution and cost accounting (plan C3 step 3 / C4 cost
// formula / D4).

export type ApiModel = 'claude-haiku-4-5' | 'claude-sonnet-5';

/**
 * Maps DB/UI values to current Anthropic API model IDs. Fail-closed: anything
 * unrecognized THROWS rather than guessing — this is what normalizes the seeded
 * placeholder 'claude-haiku' (prompts.model_default,
 * supabase/migrations/20260718120700_seed_prompts.sql) without needing a schema
 * migration, and refuses to silently pick a model if a caller ever passes garbage.
 */
export function resolveModel(value: string | null | undefined): ApiModel {
  switch (value) {
    case null:
    case undefined:
    case 'claude-haiku':
    case 'haiku':
      return 'claude-haiku-4-5';
    case 'claude-sonnet':
    case 'sonnet':
      return 'claude-sonnet-5';
    case 'claude-haiku-4-5':
      return 'claude-haiku-4-5';
    case 'claude-sonnet-5':
      return 'claude-sonnet-5';
    default:
      throw new Error(`resolveModel: unrecognized model '${value}' — refusing to guess`);
  }
}

/**
 * $ per token (per-MTok price ÷ 1e6). Sonnet 5 carries an introductory rate through
 * 2026-08-31 (Architect's own repeated decision on model choice — Haiku default,
 * Sonnet the explicit upgrade path; pricing per the claude-api skill's current table).
 */
export const PRICES: Record<
  ApiModel,
  { in: number; out: number; introIn?: number; introOut?: number; introUntil?: string }
> = {
  'claude-haiku-4-5': { in: 1 / 1e6, out: 5 / 1e6 },
  'claude-sonnet-5': {
    in: 3 / 1e6,
    out: 15 / 1e6,
    introIn: 2 / 1e6,
    introOut: 10 / 1e6,
    introUntil: '2026-08-31',
  },
};

export interface Usage {
  /**
   * == Anthropic response.usage.input_tokens — the UNCACHED REMAINDER ONLY. Never add
   * cacheReadTokens/cacheCreationTokens back into this figure; the total prompt is
   * uncachedInputTokens + cacheReadTokens + cacheCreationTokens, and doing so would
   * double-count the cached portion.
   */
  uncachedInputTokens: number;
  /** == response.usage.cache_read_input_tokens */
  cacheReadTokens: number;
  /** == response.usage.cache_creation_input_tokens */
  cacheCreationTokens: number;
  /** == response.usage.output_tokens */
  outputTokens: number;
}

/**
 * Plan C4's cost formula exactly:
 *   cost = uncached_input × in_rate
 *        + cache_read     × in_rate × 0.10
 *        + cache_creation × in_rate × 1.25   // 5-min TTL write premium
 *        + output         × out_rate
 *        × (isBatch ? 0.5 : 1)
 *
 * `now` exists only so the intro-rate gate is testable without waiting for a real
 * clock to cross 2026-08-31 — callers should omit it in production.
 */
export function cost(u: Usage, model: ApiModel, isBatch: boolean, now: Date = new Date()): number {
  const p = PRICES[model];
  const introActive = p.introUntil !== undefined && now <= new Date(`${p.introUntil}T23:59:59Z`);
  const inRate = introActive && p.introIn !== undefined ? p.introIn : p.in;
  const outRate = introActive && p.introOut !== undefined ? p.introOut : p.out;

  const raw =
    u.uncachedInputTokens * inRate +
    u.cacheReadTokens * inRate * 0.1 +
    u.cacheCreationTokens * inRate * 1.25 +
    u.outputTokens * outRate;

  return raw * (isBatch ? 0.5 : 1);
}
