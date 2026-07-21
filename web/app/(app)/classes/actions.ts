"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";

// INSERT into `classes` (RLS policy "classes: staff insert" — is_school_staff
// on the row's own school_id). membership.schoolId comes from a fresh,
// server-side lookup of the CALLER'S OWN active membership (lib/session.ts),
// never from client-supplied form data — a Server Action must never trust a
// school_id typed into a hidden field.
export async function createClass(formData: FormData): Promise<void> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    throw new Error("Only staff can create classes.");
  }

  const name = String(formData.get("name") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  if (!name) {
    throw new Error("Class name is required.");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("classes").insert({
    school_id: membership.schoolId,
    name,
    subject: subject || null,
  });

  if (error) {
    throw new Error(`Could not create class: ${error.message}`);
  }

  revalidatePath("/classes");
}
