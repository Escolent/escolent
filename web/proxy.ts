// Escolent web — session-refresh proxy (Next.js 16 renamed `middleware.ts` to
// `proxy.ts`/`export function proxy()`; the old file name is deprecated —
// verified against web/node_modules/next/dist/docs/01-app/03-api-reference/
// 03-file-conventions/proxy.md before writing this, per the plan's guardrail
// 0. Functionally this is exactly what Supabase's Next.js SSR guide calls
// "middleware": on every request it reads the session cookie, and if the
// access token is expired, refreshes it and writes the new cookies back onto
// the response — so a long page-view doesn't silently log the teacher out
// mid-session. This does NOT do authorization (no RLS-relevant decision is
// made here) — that's the per-route guard in web/lib/session.ts. This file
// only keeps the session cookie itself alive.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    // Fail open on missing config rather than crashing every request — the
    // per-route guard (lib/session.ts) still enforces auth; this proxy is an
    // optimization (keep-session-alive), not the security boundary.
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        // Unlike the Server Component/Action client (web/lib/supabase/server.ts),
        // this layer DOES have a real response to attach these cache-control
        // headers to — see @supabase/ssr's SetAllCookies type doc: any
        // response that sets auth cookies must not be cached by a CDN/reverse
        // proxy, or one user's session token can be served to a different user.
        Object.entries(headers).forEach(([key, value]) => {
          response.headers.set(key, value);
        });
      },
    },
  });

  // Triggers a token refresh (and the setAll above) if the access token has
  // expired. The return value is unused here on purpose — this proxy's only
  // job is to keep the cookie current, not to gate the route.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    // Run on everything except static assets and the favicon — those never
    // need a session refresh, and running proxy on them just adds latency.
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
