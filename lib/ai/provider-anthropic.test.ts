// Tests createAnthropicProvider's `thinking` gating logic with a hand-stubbed
// Anthropic client — zero network, zero API spend. What this file CANNOT prove (and
// does not claim to): that the real Anthropic API actually behaves the way the
// claude-api skill's model reference says it does for an omitted/disabled `thinking`
// field per model — that was confirmed against Anthropic's own documentation, not
// re-derived here. This only proves OUR code sends the right shape for each model.
import { describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { createAnthropicProvider } from './provider-anthropic.js';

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
