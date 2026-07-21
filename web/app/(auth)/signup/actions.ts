"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Both signup paths in one action (plan §3): which branch runs is decided
// ENTIRELY by whether an invite_token is present — never by anything else
// the client sends. The actual trust decision (is this token real, unused,
// unexpired, and does its email match?) happens server-side inside Postgres,
// in the handle_new_user trigger (migration 20260718120100) — this action
// only shapes raw_user_meta_data; it never writes schools/memberships itself
// and never trusts a client-supplied school_id or role.
export async function signup(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const inviteToken = String(formData.get("invite_token") ?? "").trim();
  const schoolName = String(formData.get("school_name") ?? "").trim();

  const meta = inviteToken
    ? { invite_token: inviteToken }
    : schoolName
      ? { school_name: schoolName }
      : {};

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: meta },
  });

  if (error) {
    const qs = new URLSearchParams({ error: error.message });
    if (inviteToken) qs.set("invite_token", inviteToken);
    redirect(`/signup?${qs.toString()}`);
  }

  if (!data.session) {
    // The dev project may have "confirm email" turned on, in which case
    // signUp() succeeds but returns no session (nothing to redirect into
    // yet) until the user clicks the confirmation link. Send them to /login
    // with a notice rather than to /dashboard, where the auth guard would
    // just bounce them straight back with no explanation.
    redirect("/login?notice=" + encodeURIComponent("Check your email to confirm your account, then sign in."));
  }

  redirect("/dashboard");
}
