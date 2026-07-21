// Escolent AI gateway — THE ONLY file in this repo that reads
// SUPABASE_SERVICE_ROLE_KEY (plan C2/C5). Its factory has exactly one legitimate
// caller: index.ts, which constructs it lazily and passes the resulting client into
// batch.ts's submit/ingest steps as a parameter — batch.ts itself never imports this
// file. Those steps genuinely have no user session to authenticate as (a Cloud Run
// cron job, not a request on anyone's behalf) — the literal "background job"
// exception CLAUDE.md's RLS rule carves out.
//
// gateway.ts's synchronous path must NEVER touch this file — it always uses the
// calling user's own authenticated client (plan C2). Enforced by eslint.config.mjs's
// no-restricted-imports rule, not just this comment.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function createServiceRoleClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'createServiceRoleClient: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must both be set — ' +
        'this client is only ever constructed server-side, in the batch job runtime.',
    );
  }
  return createClient(url, key, {
    // No browser session to persist or refresh — this is a long-lived backend
    // credential, not a user's auth session.
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
