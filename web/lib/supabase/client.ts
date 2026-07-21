"use client";

// Escolent web — the BROWSER Supabase client. Used only by Client Components
// that need to call supabase.auth.signUp/signInWithPassword directly (the
// auth forms). Everything that touches student data (classes, students,
// enrolments, ai_content, ...) goes through Server Actions using
// web/lib/supabase/server.ts instead — this file must never be imported by
// anything that reads/writes tenant tables.
//
// No `cookies` option is passed: @supabase/ssr's createBrowserClient falls
// back to reading/writing via `document.cookie` when both `getAll` and
// `setAll` are omitted (confirmed against the installed 0.12.3 typings) —
// exactly what a plain browser client needs, no custom wiring required.
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "createClient (browser): NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must both be set.",
    );
  }
  return createBrowserClient(url, anonKey);
}
