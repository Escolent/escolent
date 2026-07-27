// Escolent AI gateway — THE ONLY file in this repo that imports '@anthropic-ai/sdk'
// (CLAUDE.md non-negotiable #3 / ADR-002; enforced by eslint.config.mjs's
// no-restricted-imports rule, not just this comment).
//
// As of 2026-07-27's provider-agnostic widening (see provider.ts's own header):
// resolveModel()/PRICES moved IN from the old shared model.ts (now deleted) — each
// provider owns its own model-id space and pricing now, rather than the gateway
// importing one shared, Anthropic-only ApiModel union. The exact numeric values below
// are UNCHANGED from model.ts; only where they live moved.
//
// Cost is computed HERE, inline, inside complete()/batchResults() — not via a
// separate cost() method callers invoke afterward — specifically so the real
// Anthropic cache read/creation split (two different pricing multipliers, 0.10x vs
// 1.25x) is still available at computation time. `CompleteResult.usage`/
// `BatchResultItem.usage` only expose a single collapsed `cachedTokens` sum to
// cross-provider callers (gateway.ts/batch.ts never see the split), but `costUsd` is
// computed from the FULL split before that collapsing happens — this is what "cost_usd
// stays exactly accurate regardless" (2026-07-27 decision) means in practice.
import Anthropic from '@anthropic-ai/sdk';
import type {
  BatchRequestItem,
  BatchResultItem,
  BatchState,
  BatchStatus,
  CompleteParams,
  CompleteResult,
  Provider,
  SubmitBatchResult,
  Usage,
} from './provider.js';

export type ApiModel = 'claude-haiku-4-5' | 'claude-sonnet-5';

/**
 * Maps DB/UI values to current Anthropic API model IDs. Fail-closed: anything
 * unrecognized THROWS rather than guessing — this is what normalizes the seeded
 * placeholder 'claude-haiku' (prompts.model_default,
 * supabase/migrations/20260718120700_seed_prompts.sql) without needing a schema
 * migration, and refuses to silently pick a model if a caller ever passes garbage.
 * Unchanged from model.ts's original resolveModel — moved here verbatim.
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
      throw new Error(`resolveModel: unrecognized Anthropic model '${value}' — refusing to guess`);
  }
}

/**
 * $ per token (per-MTok price ÷ 1e6). Sonnet 5 carries an introductory rate through
 * 2026-08-31 (Architect's own repeated decision on model choice — Haiku default,
 * Sonnet the explicit upgrade path; pricing per the claude-api skill's current table).
 * Unchanged from model.ts's original PRICES table — moved here verbatim.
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

export interface RawAnthropicUsage {
  uncachedInputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  outputTokens: number;
}

/**
 * Plan C4's cost formula exactly, unchanged from model.ts's original `cost()` —
 * moved here, renamed, still operating on the FULL raw split. `now` exists only so
 * the intro-rate gate is testable without waiting for a real clock to cross
 * 2026-08-31 — callers should omit it in production.
 */
export function costFromRawUsage(
  u: RawAnthropicUsage,
  model: ApiModel,
  isBatch: boolean,
  now: Date = new Date(),
): number {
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

function extractText(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

/**
 * Resolves this path's ONLY `thinking` decision — model-gated, never unconditional,
 * because the two models this gateway ever calls behave differently when the field
 * is left unset entirely:
 *
 *   - Haiku 4.5 is an older-tier model for thinking purposes: it only ever thinks
 *     via the explicit opt-in `{type: 'enabled', budget_tokens}`. Omitting `thinking`
 *     is exactly equivalent to no thinking at all — confirmed against the current
 *     Anthropic model reference, not guessed. Today's Haiku path (the default model
 *     on this gateway) has always relied on that and needs no change.
 *   - Sonnet 5 (the `ctx.model` upgrade path) is NOT the same: it defaults to
 *     ADAPTIVE thinking when `thinking` is left unset — extra latency, extra output
 *     tokens (thinking blocks), extra cost, none of it opted into. Explicitly
 *     disabling it here is what keeps the Sonnet-5 upgrade path from silently
 *     changing this gateway's cost/latency profile the moment it's actually used,
 *     rather than only on some later day someone happens to notice the bill.
 *
 * `{type: 'disabled'}` is confirmed valid against the installed SDK version
 * (@anthropic-ai/sdk 0.70.1, whose ThinkingConfigParam union is exactly
 * `ThinkingConfigEnabled | ThinkingConfigDisabled` — checked directly in
 * node_modules, not assumed) — re-verify this comment if the SDK is ever upgraded to
 * a version whose types include an `adaptive` variant, since that would be the more
 * accurate way to express "explicitly not adaptive" if the API ever stops accepting
 * `disabled` as a synonym for it.
 */
function thinkingFor(model: ApiModel): Anthropic.ThinkingConfigParam | undefined {
  return model === 'claude-sonnet-5' ? { type: 'disabled' } : undefined;
}

function toBatchState(s: 'in_progress' | 'canceling' | 'ended'): BatchState {
  // Anthropic's three-value enum collapses onto the generic four-value one.
  // 'canceling' has no distinct generic counterpart (it's still "in flight" from a
  // caller's perspective — batch.ts only ever branches on `=== 'completed'`) — mapped
  // to 'processing' rather than inventing a fifth generic state nothing consumes yet.
  if (s === 'ended') return 'completed';
  return 'processing';
}

export function createAnthropicProvider(client: Anthropic = new Anthropic()): Provider {
  return {
    id: 'anthropic',
    resolveModel,

    async complete(p: CompleteParams): Promise<CompleteResult> {
      const model = resolveModel(p.model);
      // Non-streaming — plan C3 step 5's own stated reasoning ("response sizes here
      // are small").
      const response = await client.messages.create({
        model,
        max_tokens: p.maxTokens,
        system: p.system,
        messages: [{ role: 'user', content: p.user }],
        thinking: thinkingFor(model),
      });

      const cacheReadTokens = response.usage.cache_read_input_tokens ?? 0;
      const cacheCreationTokens = response.usage.cache_creation_input_tokens ?? 0;

      // Full-precision cost, computed HERE from the raw split — see this file's
      // header. gateway.ts's synchronous path never sets cache_control, so both
      // Anthropic-side figures are 0 in practice today regardless; the full-
      // precision path is exercised for real once the batch path (which does use
      // caching) is involved.
      const costUsd = costFromRawUsage(
        {
          uncachedInputTokens: response.usage.input_tokens,
          cacheReadTokens,
          cacheCreationTokens,
          outputTokens: response.usage.output_tokens,
        },
        model,
        false,
      );

      return {
        output: extractText(response.content),
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          // Collapsed sum for cross-provider callers — costUsd above already used
          // the full split, so nothing downstream needs to recompute from this.
          cachedTokens: cacheReadTokens + cacheCreationTokens,
        },
        costUsd,
        stopReason: response.stop_reason,
      };
    },

    async submitBatch(items: BatchRequestItem[]): Promise<SubmitBatchResult> {
      // Manual cache_control on the system block (plan C4 step 2) — only when the
      // caller determined the shared prefix clears the ~4096-token minimum;
      // otherwise pass system as a plain string (marking cache_control on a prefix
      // that can't be cached would silently do nothing — see the plan's honest
      // caching caveat).
      const batch = await client.messages.batches.create({
        requests: items.map((item) => ({
          custom_id: item.customId,
          params: {
            model: resolveModel(item.model),
            max_tokens: item.maxTokens,
            system: item.cacheableSystem
              ? [{ type: 'text' as const, text: item.system, cache_control: { type: 'ephemeral' as const } }]
              : item.system,
            messages: [{ role: 'user' as const, content: item.user }],
          },
        })),
      });
      return { batchId: batch.id };
    },

    async batchStatus(batchId: string): Promise<BatchStatus> {
      const batch = await client.messages.batches.retrieve(batchId);
      return {
        state: toBatchState(batch.processing_status),
        counts: {
          processing: batch.request_counts.processing,
          succeeded: batch.request_counts.succeeded,
          errored: batch.request_counts.errored,
          canceled: batch.request_counts.canceled,
          expired: batch.request_counts.expired,
        },
      };
    },

    async *batchResults(batchId: string): AsyncIterable<BatchResultItem> {
      // Keyed by custom_id in whatever order Anthropic streams them — batch.ts must
      // never assume this matches submission order (plan C4 step 3).
      for await (const entry of await client.messages.batches.results(batchId)) {
        if (entry.result.type === 'succeeded') {
          const message = entry.result.message;
          const cacheReadTokens = message.usage.cache_read_input_tokens ?? 0;
          const cacheCreationTokens = message.usage.cache_creation_input_tokens ?? 0;
          // The real model used for THIS item — read back off the Anthropic Message
          // object itself (message.model), not assumed from the batch's overall
          // prompt default. All items in one Escolent batch run do use the same
          // model in practice (submitBatch builds every item from one resolved
          // model), but reading it back per-item here is what actually guarantees
          // correct pricing rather than relying on that invariant holding — a wrong
          // assumption here would silently mis-price a Sonnet item as Haiku.
          const itemModel = resolveModel(message.model);
          const costUsd = costFromRawUsage(
            {
              uncachedInputTokens: message.usage.input_tokens,
              cacheReadTokens,
              cacheCreationTokens,
              outputTokens: message.usage.output_tokens,
            },
            itemModel,
            true, // isBatch — Anthropic's Batches API bills at 50% (plan C4)
          );
          const usage: Usage = {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
            cachedTokens: cacheReadTokens + cacheCreationTokens,
          };
          yield {
            customId: entry.custom_id,
            status: 'succeeded',
            output: extractText(message.content),
            usage,
            costUsd,
            stopReason: message.stop_reason,
          };
        } else {
          yield { customId: entry.custom_id, status: entry.result.type };
        }
      }
    },
  };
}
