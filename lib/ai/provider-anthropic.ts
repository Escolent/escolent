// Escolent AI gateway — THE ONLY file in this repo that imports '@anthropic-ai/sdk'
// (CLAUDE.md non-negotiable #3 / ADR-002; enforced by eslint.config.mjs's
// no-restricted-imports rule, not just this comment).
import Anthropic from '@anthropic-ai/sdk';
import type { CompleteParams, CompleteResult, Provider } from './provider.js';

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

      const output = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('');

      return {
        output,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheCreationTokens: response.usage.cache_creation_input_tokens ?? 0,
        },
        stopReason: response.stop_reason,
      };
    },

    async submitBatch(): Promise<never> {
      throw new Error('provider-anthropic.submitBatch: not implemented — see plan step 3');
    },

    async results(): Promise<never> {
      throw new Error('provider-anthropic.results: not implemented — see plan step 3');
    },
  };
}
