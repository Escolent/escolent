// Escolent AI gateway — package entrypoint. `ai.run()`/`ai.scheduleBatchRun()` are the
// ONLY entry points feature code should ever call (CLAUDE.md non-negotiable #3).
//
// The real Provider is bound here so gateway.ts/batch.ts stay provider-agnostic and
// testable with a stub — nothing about their own logic depends on Anthropic
// specifically. Same reasoning for the service_role client: constructed LAZILY (only
// on the first actual submitBatch/ingestBatch call), never at module import time —
// importing this file (e.g. to call ai.run(), or in a test) must never require
// SUPABASE_SERVICE_ROLE_KEY to be set just because batch.ts's functions exist.
import type { SupabaseClient } from '@supabase/supabase-js';
import { ingestBatch, scheduleBatchRun, submitBatch } from './batch.js';
import { createServiceRoleClient } from './db.js';
import { run } from './gateway.js';
import { createAnthropicProvider } from './provider-anthropic.js';
import type { AiRunContext, AiRunResult, ScheduleBatchContext } from './contract.js';
import type { AiTask } from './tasks.js';

const defaultProvider = createAnthropicProvider();

let serviceRoleClient: SupabaseClient | undefined;
function getServiceRoleClient(): SupabaseClient {
  serviceRoleClient ??= createServiceRoleClient();
  return serviceRoleClient;
}

export const ai = {
  run: (task: AiTask, input: Record<string, string>, ctx: AiRunContext): Promise<AiRunResult> =>
    run(task, input, ctx, defaultProvider),

  scheduleBatchRun: (task: AiTask, ctx: ScheduleBatchContext): Promise<{ runId: string }> =>
    scheduleBatchRun(task, ctx),

  submitBatch: (runId: string): Promise<{ batchId: string }> =>
    submitBatch(runId, getServiceRoleClient(), defaultProvider),

  ingestBatch: (runId: string): Promise<{ generations: number; drafts: number }> =>
    ingestBatch(runId, getServiceRoleClient(), defaultProvider),
};

export type { AiTask, AiRunContext, AiRunResult, ScheduleBatchContext };
export { AiAuthzError, AiContentError, AiGatewayError } from './errors.js';
