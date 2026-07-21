// Escolent web — the "who am I, here" guard every product route uses.
// Loads the signed-in user's own membership row (via their own client — RLS
// policy "memberships: self or staff can read" is what actually allows this
// read; there is nothing special about this function beyond calling
// supabase.auth.getUser() then querying `memberships`).
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type MembershipRole = "owner" | "admin" | "staff" | "guardian";

export interface CurrentMembership {
  userId: string;
  email: string | null;
  schoolId: string;
  schoolName: string;
  role: MembershipRole;
}

/**
 * `cache()` memoizes this per-request (React's server request-scoped cache),
 * so the layout and every page under it can each call this without paying
 * for a fresh auth + membership round trip per component.
 *
 * NOTE — a person can hold more than one membership (staff at one school,
 * guardian at another — see the memberships table comment in
 * 20260718120000_initial_schema.sql). This MVP takes ONE membership and
 * treats it as "the" school for the whole session; a real multi-school
 * switcher is future work, not built here. Which one it picks is
 * deterministic on purpose (see ROLE_RANK below) — an unordered `limit(1)`
 * would let Postgres return an arbitrary row, so a Deputy Head who is also a
 * parent at her own school could land in guardian context one day and staff
 * context the next, with no explanation. Flagged in the handoff notes, not
 * silently assumed.
 */
const ROLE_RANK: Record<MembershipRole, number> = { owner: 0, admin: 1, staff: 2, guardian: 3 };

export const getCurrentMembership = cache(async (): Promise<CurrentMembership> => {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: memberships, error } = await supabase
    .from("memberships")
    .select("school_id, role, created_at, schools(name)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .is("deleted_at", null)
    .returns<
      { school_id: string; role: MembershipRole; created_at: string; schools: { name: string } | null }[]
    >();

  if (error || !memberships || memberships.length === 0) {
    // Every real sign-up gets a membership from handle_new_user (migration
    // 20260718120100). Reaching here means something is genuinely wrong
    // (e.g. the membership was suspended) rather than "just not logged in
    // yet" — sending back to /login is the safe, simple fallback for an MVP.
    redirect("/login");
  }

  // Staff-tier roles win over guardian (this MVP's whole UI is staff-shaped),
  // then the oldest membership — stable across requests, not "whatever
  // Postgres happened to return first."
  const membership = [...memberships].sort((a, b) => {
    const rankDiff = ROLE_RANK[a.role] - ROLE_RANK[b.role];
    return rankDiff !== 0 ? rankDiff : a.created_at.localeCompare(b.created_at);
  })[0];

  return {
    userId: user.id,
    email: user.email ?? null,
    schoolId: membership.school_id,
    schoolName: membership.schools?.name ?? "Your school",
    role: membership.role,
  };
});

export function isStaffRole(role: MembershipRole): boolean {
  return role === "owner" || role === "admin" || role === "staff";
}

export function isAdminRole(role: MembershipRole): boolean {
  return role === "owner" || role === "admin";
}
