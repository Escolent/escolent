// Escolent AI gateway — the public contract (plan C1, corrected per C2's dual-credential
// redesign). Split from gateway.ts so a future batch.ts (step 3) can share these types
// without importing gateway.ts itself.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface AiRunContext {
  /**
   * The CALLING USER's own authenticated Supabase client — built from their session
   * cookies (e.g. via @supabase/ssr's createServerClient), inside the Server Action or
   * route handler already handling their request. RLS evaluates auth.uid() from this
   * client's own JWT. NEVER a service_role client on this path — see plan C2.
   *
   * TODO(follow-up): tighten to SupabaseClient<Database> once a generated types file
   * exists for this schema — none does yet, so this stays untyped rather than
   * inventing one here.
   */
  supabase: SupabaseClient;
  /**
   * Which school's prompt override / content row to scope to. Advisory for filtering
   * only — it carries no trust on its own. RLS's WITH CHECK on ai_generations/
   * ai_content is what actually enforces it (plan C2/C3).
   */
  schoolId: string;
  /** Explicit upgrade path (e.g. 'claude-sonnet-5'); omit to use the prompt's own default (Haiku). */
  model?: string;
  /** Opt in to caching the rendered prefix. Default false — a no-op on this path (plan C3 step 6). */
  cache?: boolean;
  persist?: {
    contentType: string;
    subjectStudentId?: string;
    classId?: string;
  };
}

export interface AiRunResult {
  /** ai_generations.id — always written before this function returns OR before it throws (plan C6). */
  generationId: string;
  /** ai_content.id — only set if ctx.persist was provided. */
  contentId?: string;
  output: unknown;
  /** The resolved API model ID actually used. */
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    /** Generic collapsed sum — see provider.ts's Usage type for why the
     * Anthropic-specific read/creation split isn't exposed at this public boundary.
     * Not persisted anywhere today (ai_generations has no cache-token columns at
     * all), so this is a pure in-memory shape change, not a behavior change. */
    cachedTokens?: number;
    costUsd: number;
    latencyMs: number;
  };
}

/**
 * scheduleBatchRun's context (plan C4 step 1 / step-3 scope decision: whole-school
 * only — no caller-supplied item list, and therefore no new ai_batch_runs column to
 * carry one). Deliberately narrower than AiRunContext: no `model` override (nothing on
 * ai_batch_runs persists one; the batch always uses the resolved prompt's own
 * model_default) and no `persist`/`cache` (batch always persists a draft per
 * succeeded item, and caching is a submit-time decision made from the shared prefix's
 * length, not a per-call opt-in).
 */
export interface ScheduleBatchContext {
  /** The CALLING STAFF MEMBER's own authenticated client — same rule as AiRunContext.supabase. */
  supabase: SupabaseClient;
  schoolId: string;
}
