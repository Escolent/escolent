// Escolent AI gateway — THE ONLY file in this repo that imports '@anthropic-ai/sdk'
// (CLAUDE.md non-negotiable #3 / ADR-002; enforced by eslint.config.mjs's
// no-restricted-imports rule, not just this comment).
import Anthropic from '@anthropic-ai/sdk';
import type {
  BatchRequestItem,
  BatchResultItem,
  BatchStatus,
  CompleteParams,
  CompleteResult,
  Provider,
  SubmitBatchResult,
} from './provider.js';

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
function thinkingFor(model: CompleteParams['model']): Anthropic.ThinkingConfigParam | undefined {
  return model === 'claude-sonnet-5' ? { type: 'disabled' } : undefined;
}

export function createAnthropicProvider(client: Anthropic = new Anthropic()): Provider {
  return {
    async complete(p: CompleteParams): Promise<CompleteResult> {
      // Non-streaming — plan C3 step 5's own stated reasoning ("response sizes here
      // are small").
      const response = await client.messages.create({
        model: p.model,
        max_tokens: p.maxTokens,
        system: p.system,
        messages: [{ role: 'user', content: p.user }],
        thinking: thinkingFor(p.model),
      });

      return {
        output: extractText(response.content),
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheCreationTokens: response.usage.cache_creation_input_tokens ?? 0,
        },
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
            model: item.model,
            max_tokens: item.maxTokens,
            system: item.cacheSystem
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
        processingStatus: batch.processing_status,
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
          yield {
            customId: entry.custom_id,
            status: 'succeeded',
            output: extractText(message.content),
            usage: {
              inputTokens: message.usage.input_tokens,
              outputTokens: message.usage.output_tokens,
              cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
              cacheCreationTokens: message.usage.cache_creation_input_tokens ?? 0,
            },
            stopReason: message.stop_reason,
          };
        } else {
          yield { customId: entry.custom_id, status: entry.result.type };
        }
      }
    },
  };
}
