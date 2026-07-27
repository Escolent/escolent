"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole } from "@/lib/session";

interface ParsedTermForm {
  name: string;
  startsOn: string;
  endsOn: string;
}

function parseTermForm(formData: FormData): ParsedTermForm {
  const name = String(formData.get("name") ?? "").trim();
  const startsOn = String(formData.get("starts_on") ?? "").trim();
  const endsOn = String(formData.get("ends_on") ?? "").trim();
  if (!name) {
    throw new Error('Give this term a name — e.g. "Term 1".');
  }
  if (!startsOn || !endsOn) {
    throw new Error("Both a start and an end date are required.");
  }
  if (endsOn < startsOn) {
    throw new Error("The end date can't be before the start date.");
  }
  return { name, startsOn, endsOn };
}

// Overlap is enforced by the database (the `terms_no_overlap_per_school`
// GiST exclusion constraint, gradebook migration) — not re-checked here.
// SQLSTATE 23P01 is Postgres's exclusion-violation code; caught and turned
// into the design spec's own plain-English copy rather than surfacing a raw
// constraint-name error to a non-technical admin.
function friendlyTermError(error: { code?: string; message: string }): string {
  if (error.code === "23P01") {
    return "Those dates overlap another term.";
  }
  return `Could not save this term: ${error.message}`;
}

// INSERT into `terms` (RLS policy "terms: admins insert" — is_school_admin).
export async function addTerm(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isAdminRole(membership.role)) {
    throw new Error("Only school admins can manage terms.");
  }

  const { name, startsOn, endsOn } = parseTermForm(formData);
  const supabase = await createClient();

  const { error } = await supabase.from("terms").insert({
    school_id: membership.schoolId,
    name,
    starts_on: startsOn,
    ends_on: endsOn,
  });

  if (error) {
    throw new Error(friendlyTermError(error));
  }

  revalidatePath("/settings/terms");
}

// UPDATE an existing term. school_id is re-asserted in the WHERE clause
// (never trusted from the form) — the RLS policy would reject a cross-school
// attempt anyway, but this keeps the same explicit, defense-in-depth
// discipline as every other actions.ts file in this product.
export async function editTerm(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isAdminRole(membership.role)) {
    throw new Error("Only school admins can manage terms.");
  }

  const termId = String(formData.get("term_id") ?? "");
  if (!termId) {
    throw new Error("Missing term.");
  }

  const { name, startsOn, endsOn } = parseTermForm(formData);
  const supabase = await createClient();

  const { error, count } = await supabase
    .from("terms")
    .update({ name, starts_on: startsOn, ends_on: endsOn }, { count: "exact" })
    .eq("id", termId)
    .eq("school_id", membership.schoolId);

  if (error) {
    throw new Error(friendlyTermError(error));
  }
  if (!count) {
    throw new Error("That term wasn't found (or isn't in your school).");
  }

  revalidatePath("/settings/terms");
}
