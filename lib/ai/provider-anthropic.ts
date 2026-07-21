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

export function createAnthropicProvider(client: Anthropic = new Anthropic()): Provider {
  return {
    async complete(p: CompleteParams): Promise<CompleteResult> {
      // Non-streaming — plan C3 step 5's own stated reasoning ("response sizes here
      // are small"). No `thinking` field is passed. Flagged deliberately, not
      // guessed: Haiku 4.5 (the default model on this path) is not documented as an
      // adaptive-thinking model, and passing an unsupported thinking config can 400;
      // omitting the field entirely is always valid since it's optional. If the
      // Sonnet-5 upgrade path (ctx.model) is later found to need thinking explicitly
      // disabled or configured, that must be gated on `p.model === 'claude-sonnet-5'`
      // specifically — never applied unconditionally, since Haiku 4.5 may reject it.
      // Verify against the installed SDK version before changing this.
      const response = await client.messages.create({
        model: p.model,
        max_tokens: p.maxTokens,
        system: p.system,
        messages: [{ role: 'user', content: p.user }],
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
