"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Plain form -> Server Action, no client JS required (progressive
// enhancement, matches the rest of this app). Runs on the SERVER client
// (web/lib/supabase/server.ts) so the resulting session cookie is written
// straight onto this request's response — a Server Action is one of the two
// places (the other being a Route Handler) Next.js actually allows a cookie
// write from.
export async function login(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  redirect("/dashboard");
}
