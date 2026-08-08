// Escolent — subscription tier gating (T-23/T-24, DESIGN.md §4.8's UE-09).
//
// Scope note, same honesty this codebase's other narrow-infrastructure files
// carry (cost-cap.ts, offline-queue.ts): this is the FIRST tier-gating check
// anywhere in the product, built specifically to gate the Understanding
// Engine (R6) — not a general entitlements system. No other feature
// (SIS/attendance/gradebook/report cards) calls this file or checks
// `schools.tier` at all; they predate this column and were deliberately left
// alone (see the migration's own comment on why the column defaults to
// 'full_school_os', not 'free'). Understanding Engine itself (R6) has no
// routes yet either — Slice 0 of TASKS.md hasn't started — so as of this
// file's creation, nothing in the running app actually calls
// `requireUnderstandingEngineAccess` outside of
// app/(app)/understanding-engine/page.tsx, a small placeholder route built
// alongside this file specifically to prove the gate works end-to-end (see
// that file for why it's more than an empty stub).
//
// Pure decision logic (hasUnderstandingEngineAccess) is DOM/DB-free and
// unit-tested here, same split as every other lib/ file in this codebase.
// The one DB read (which tier a school is actually on) is a separate, thin
// function — see TierQueryClient below for why it takes the real
// SupabaseClient type rather than a narrow structural interface.
import type { SupabaseClient } from "@supabase/supabase-js";

export type SchoolTier = "free" | "add_on" | "full_school_os" | "enterprise";

export const SCHOOL_TIERS: readonly SchoolTier[] = ["free", "add_on", "full_school_os", "enterprise"];

export function isSchoolTier(value: string): value is SchoolTier {
  return (SCHOOL_TIERS as readonly string[]).includes(value);
}

/**
 * REQUIREMENTS.md §1.3's tier/feature map: Understanding Engine (R6) is
 * available on Add-on and above (Add-on, Full School-OS, Enterprise) — NOT
 * on Free. Named here as the single source of truth for this one gate,
 * rather than inlining the tier list at each call site.
 */
const TIERS_WITH_UNDERSTANDING_ENGINE: readonly SchoolTier[] = ["add_on", "full_school_os", "enterprise"];

export function hasUnderstandingEngineAccess(tier: SchoolTier): boolean {
  return TIERS_WITH_UNDERSTANDING_ENGINE.includes(tier);
}

/**
 * Untyped `SupabaseClient` — same pragmatic choice as lib/ai/contract.ts's
 * own AiRunContext.supabase (its comment: "this stays untyped rather than
 * inventing one here", since no generated Database types file exists for
 * this schema yet). A hand-rolled narrow structural interface was tried
 * here first (matching cost-cap.ts's CostCapQueryClient) and hit a real
 * TS2589 ("type instantiation excessively deep") comparing a custom
 * object-literal shape against the SDK's real, heavily-overloaded
 * `.from().select().eq()` generic chain — a known rough edge of
 * @supabase/supabase-js's types, not a mistake in the narrow shape itself.
 * Accepting the real type directly (this file's only consumer with real
 * data, requireUnderstandingEngineAccess, is called with a real client) is
 * what avoids it; tests below cast a plain fake object through it instead.
 */
export type TierQueryClient = SupabaseClient;

/**
 * Reads the school's real tier. Falls back to 'free' — the STRICTEST
 * possible tier, not the schema's own 'full_school_os' default — for any
 * read failure, missing row, or unrecognised value. This is the opposite
 * failure direction from the schema default's own reasoning (which
 * deliberately avoids retroactively locking out existing features): once a
 * caller is asking this specific question ("can this school use the
 * Understanding Engine"), a read failure must never silently grant access —
 * fail closed, matching every other entitlement/authorisation check in this
 * codebase (RLS itself denies by default; this does the same at the
 * application layer for a check RLS alone can't express).
 */
export async function resolveSchoolTier(client: TierQueryClient, schoolId: string): Promise<SchoolTier> {
  try {
    const { data, error } = await client
      .from("schools")
      .select("tier")
      .eq("id", schoolId)
      .maybeSingle<{ tier: string }>();
    if (error || !data || !isSchoolTier(data.tier)) {
      return "free";
    }
    return data.tier;
  } catch {
    return "free";
  }
}

export interface UnderstandingEngineAccessResult {
  tier: SchoolTier;
  allowed: boolean;
}

/**
 * The one function a route/action actually calls. Combines the DB read and
 * the pure decision so a call site doesn't have to remember both steps or
 * their fail-closed ordering.
 */
export async function requireUnderstandingEngineAccess(
  client: TierQueryClient,
  schoolId: string,
): Promise<UnderstandingEngineAccessResult> {
  const tier = await resolveSchoolTier(client, schoolId);
  return { tier, allowed: hasUnderstandingEngineAccess(tier) };
}
