// Escolent AI gateway — package entrypoint. `ai.run()` is the ONLY entry point feature
// code should ever call for the synchronous path (CLAUDE.md non-negotiable #3).
//
// The real Provider is bound here so gateway.ts itself stays provider-agnostic and
// testable with a stub (see gateway.test.ts) — nothing about run()'s own logic depends
// on Anthropic specifically.
import { run } from './gateway.js';
import { createAnthropicProvider } from './provider-anthropic.js';
import type { AiRunContext, AiRunResult } from './contract.js';
import type { AiTask } from './tasks.js';

const defaultProvider = createAnthropicProvider();

export const ai = {
  run: (task: AiTask, input: Record<string, string>, ctx: AiRunContext): Promise<AiRunResult> =>
    run(task, input, ctx, defaultProvider),
};

export type { AiTask, AiRunContext, AiRunResult };
export { AiAuthzError, AiContentError, AiGatewayError } from './errors.js';
