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
    cacheReadTokens: number;
    cacheCreationTokens: number;
    costUsd: number;
    latencyMs: number;
  };
}
