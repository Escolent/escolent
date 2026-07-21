"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole, type MembershipRole } from "@/lib/session";

const INVITE_ROLES: MembershipRole[] = ["admin", "staff"];

// INSERT into `invites` (RLS policy "invites: admins insert" — is_school_admin).
// This is the ONLY legitimate way a new user joins an EXISTING school (see
// migration 20260718120100_auth_membership_bootstrap.sql's file header) — the
// token this creates is what handle_new_user trusts, server-side, when
// someone signs up with ?invite_token=... .
export async function createInvite(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isAdminRole(membership.role)) {
    throw new Error("Only school admins can invite colleagues.");
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "");
  if (!email) {
    throw new Error("An email address is required.");
  }
  if (!INVITE_ROLES.includes(role as MembershipRole)) {
    throw new Error("Pick a role to invite them as.");
  }

  const supabase = await createClient();
  const token = randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { error } = await supabase.from("invites").insert({
    school_id: membership.schoolId,
    email,
    role,
    token,
    expires_at: expiresAt,
    invited_by: membership.userId,
  });

  if (error) {
    throw new Error(`Could not create invite: ${error.message}`);
  }

  revalidatePath("/settings/invites");
}
