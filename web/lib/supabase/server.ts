// Escolent web — the SERVER Supabase client. This is what every Server
// Component and Server Action uses to read/write tenant data, and it is the
// ONLY client ever passed as `ctx.supabase` into `ai.run()` (lib/ai/gateway.ts).
// It is built from the SIGNED-IN USER'S OWN session cookies — RLS evaluates
// `auth.uid()` from this client's JWT, exactly like any other authenticated
// request. This file must NEVER construct or import a service-role client
// (that's lib/ai/db.ts, which only the batch job runtime may touch) — a
// service-role client bypasses RLS entirely and would defeat tenant
// isolation for every query issued through it.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function createClient(): Promise<SupabaseClient> {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("createClient (server): SUPABASE_URL and SUPABASE_ANON_KEY must both be set.");
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        // Next.js only allows writing cookies from a Server Action or Route
        // Handler, never from a Server Component's render — calling `.set()`
        // there throws. We swallow that specific case: proxy.ts (the
        // session-refresh proxy) is what keeps the session cookie current
        // for plain page renders; this catch just means a token refresh
        // triggered mid-render isn't persisted from THIS call site, not that
        // auth is broken. The `headers` argument @supabase/ssr also passes
        // here (cache-control hints for a CDN in front of the app) has
        // nothing to attach to from a Server Component/Action — there is no
        // response-headers API at this layer in Next.js — so it is
        // intentionally unused; proxy.ts is where those headers do get set.
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called during a Server Component render — see comment above.
        }
      },
    },
  });
}
